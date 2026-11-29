/**
 * EB-REMOTE — Connection Management Subsystem
 * Manages active device state, pairing handshakes, persistent history,
 * reconnection logic, and command dispatch to connected Smart TVs.
 * Never pretends a device is connected when it is not.
 */

(function (window) {
  'use strict';

  const STORAGE_KEY_ACTIVE = 'eb_remote_active_device';
  const STORAGE_KEY_RECENTS = 'eb_remote_recents';
  const MAX_RECENTS = 5;

  class ConnectionService {
    constructor() {
      this.activeDevice = this.loadActiveDevice();
      this.connectionStatus = 'disconnected'; // 'disconnected' | 'connecting' | 'connected' | 'pairing'
      this.statusListeners = [];
    }

    /**
     * Subscribe to connection status changes
     */
    onStatusChange(callback) {
      if (typeof callback === 'function') {
        this.statusListeners.push(callback);
      }
    }

    /**
     * Notify all listeners of status updates
     */
    emitStatus(status, details = {}) {
      this.connectionStatus = status;
      this.statusListeners.forEach((fn) => {
        try {
          fn(status, details);
        } catch (e) {
          console.error('[EB-REMOTE] Status listener error:', e);
        }
      });
    }

    /**
     * Get currently active device
     */
    getActiveDevice() {
      return this.activeDevice;
    }

    /**
     * Set active device in memory and storage
     */
    setActiveDevice(device) {
      this.activeDevice = device;
      try {
        if (device) {
          localStorage.setItem(STORAGE_KEY_ACTIVE, JSON.stringify(device));
        } else {
          localStorage.removeItem(STORAGE_KEY_ACTIVE);
        }
      } catch (e) {
        console.warn('[EB-REMOTE] Failed to persist active device:', e);
      }
    }

    /**
     * Load persisted active device
     */
    loadActiveDevice() {
      try {
        const data = localStorage.getItem(STORAGE_KEY_ACTIVE);
        return data ? JSON.parse(data) : null;
      } catch (e) {
        return null;
      }
    }

    /**
     * Get list of recently connected TVs
     */
    getRecentDevices() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_RECENTS);
        return raw ? JSON.parse(raw) : [];
      } catch (e) {
        return [];
      }
    }

    /**
     * Save a device to recents list
     */
    saveRecentDevice(device) {
      if (!device || !device.ip) return;
      let recents = this.getRecentDevices();

      // Deduplicate by IP or ID
      recents = recents.filter((d) => d.ip !== device.ip && d.id !== device.id);

      // Prepend newest
      recents.unshift({
        id: device.id || `tv-${device.ip}`,
        name: device.name || 'Smart TV',
        ip: device.ip,
        brand: (device.brand || 'generic').toLowerCase(),
        model: device.model || '',
        lastConnected: Date.now()
      });

      if (recents.length > MAX_RECENTS) {
        recents = recents.slice(0, MAX_RECENTS);
      }

      try {
        localStorage.setItem(STORAGE_KEY_RECENTS, JSON.stringify(recents));
      } catch (e) {
        console.warn('[EB-REMOTE] Failed to update recents:', e);
      }
    }

    /**
     * Clear all recents
     */
    clearRecentDevices() {
      try {
        localStorage.removeItem(STORAGE_KEY_RECENTS);
      } catch (e) {
        console.warn('[EB-REMOTE] Failed to clear recents:', e);
      }
    }

    /**
     * Initiate connection to a target TV
     */
    async connect(device) {
      if (!device || !device.ip) {
        throw new Error('Invalid device parameters provided.');
      }

      this.emitStatus('connecting', { device });

      const bridgeUrl = window.EB_DISCOVERY ? window.EB_DISCOVERY.getBridgeUrl() : 'http://localhost:3000';
      const bridgeOnline = window.EB_DISCOVERY ? await window.EB_DISCOVERY.pingBridge() : false;

      // Case 1: Connect via Local Bridge
      if (bridgeOnline) {
        return await this.connectViaBridge(bridgeUrl, device);
      }

      // Case 2: Direct Browser connection (e.g., Roku HTTP API)
      if (device.brand === 'roku') {
        return await this.connectDirectRoku(device);
      }

      // Case 3: TV requires local bridge socket (Samsung / LG / Android TV)
      throw new Error(
        `Direct browser communication with ${device.brand.toUpperCase()} requires the EB-REMOTE Local Bridge (node server.js). Start the bridge in the "server/" folder and retry.`
      );
    }

    /**
     * Connect through Node.js Bridge Server
     */
    async connectViaBridge(bridgeUrl, device) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);

      try {
        const response = await fetch(`${bridgeUrl}/api/connect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ device }),
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || `Bridge returned HTTP ${response.status}`);
        }

        const data = await response.json();

        // Check if TV requires pairing PIN code (e.g. LG webOS prompt)
        if (data.status === 'pairing_required') {
          this.emitStatus('pairing', { device, prompt: data.prompt });
          return {
            success: false,
            needsPairing: true,
            prompt: data.prompt || 'Enter the PIN displayed on your TV screen:'
          };
        }

        if (data.status === 'connected') {
          this.setActiveDevice(device);
          this.saveRecentDevice(device);
          this.emitStatus('connected', { device });
          return { success: true };
        }

        throw new Error(data.message || 'Connection could not be established.');
      } catch (err) {
        clearTimeout(timeoutId);
        this.emitStatus('disconnected');
        throw err;
      }
    }

    /**
     * Direct Roku TV Health Check & Connection
     */
    async connectDirectRoku(device) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);

      try {
        const res = await fetch(`http://${device.ip}:8060/query/device-info`, {
          method: 'GET',
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          this.setActiveDevice(device);
          this.saveRecentDevice(device);
          this.emitStatus('connected', { device });
          return { success: true };
        } else {
          throw new Error(`Roku returned status code ${res.status}`);
        }
      } catch (err) {
        clearTimeout(timeoutId);
        this.emitStatus('disconnected');
        throw new Error(`Could not reach Roku at ${device.ip}. Ensure it is ON and on the same Wi-Fi.`);
      }
    }

    /**
     * Confirm Pairing PIN with target TV
     */
    async confirmPairing(device, pin) {
      const bridgeUrl = window.EB_DISCOVERY ? window.EB_DISCOVERY.getBridgeUrl() : 'http://localhost:3000';

      try {
        const response = await fetch(`${bridgeUrl}/api/pair`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ device, pin })
        });

        const data = await response.json();
        if (response.ok && data.status === 'connected') {
          this.setActiveDevice(device);
          this.saveRecentDevice(device);
          this.emitStatus('connected', { device });
          return { success: true };
        } else {
          return { success: false, error: data.error || 'Pairing failed. Incorrect PIN.' };
        }
      } catch (err) {
        return { success: false, error: err.message || 'Network error during pairing.' };
      }
    }

    /**
     * Disconnect active device
     */
    async disconnect() {
      const dev = this.activeDevice;
      this.setActiveDevice(null);
      this.emitStatus('disconnected');

      if (dev && window.EB_DISCOVERY) {
        const bridgeUrl = window.EB_DISCOVERY.getBridgeUrl();
        fetch(`${bridgeUrl}/api/disconnect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ device: dev })
        }).catch(() => {});
      }
    }

    /**
     * Dispatch remote control command to the active TV
     */
    async sendCommand(command, params = {}) {
      if (!this.activeDevice) {
        throw new Error('No Smart TV currently connected.');
      }

      const device = this.activeDevice;
      const bridgeOnline = window.EB_DISCOVERY ? await window.EB_DISCOVERY.pingBridge() : false;

      // Handle Direct Roku commands if bridge is not in use
      if (!bridgeOnline && device.brand === 'roku') {
        return await this.sendDirectRokuCommand(device.ip, command);
      }

      // Forward to Bridge Server
      if (bridgeOnline) {
        const bridgeUrl = window.EB_DISCOVERY.getBridgeUrl();
        const response = await fetch(`${bridgeUrl}/api/control`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            device,
            command,
            params
          })
        });

        if (!response.ok) {
          const err = await response.json().catch(() => ({}));
          throw new Error(err.error || `Control command failed (HTTP ${response.status})`);
        }

        return await response.json();
      }

      throw new Error('Command failed: Local Bridge server is offline.');
    }

    /**
     * Direct Roku ECP keypress HTTP call
     */
    async sendDirectRokuCommand(ip, command) {
      const keyMap = {
        'POWER': 'Power',
        'UP': 'Up',
        'DOWN': 'Down',
        'LEFT': 'Left',
        'RIGHT': 'Right',
        'OK': 'Select',
        'BACK': 'Back',
        'HOME': 'Home',
        'VOLUME_UP': 'VolumeUp',
        'VOLUME_DOWN': 'VolumeDown',
        'MUTE': 'VolumeMute',
        'CHANNEL_UP': 'ChannelUp',
        'CHANNEL_DOWN': 'ChannelDown',
        'PLAY_PAUSE': 'Play',
        'REWIND': 'Rev',
        'FAST_FORWARD': 'Fwd',
        'INFO': 'Info'
      };

      const rokuKey = keyMap[command] || command;
      const res = await fetch(`http://${ip}:8060/keypress/${rokuKey}`, {
        method: 'POST',
        mode: 'no-cors' // Roku accepts POST without CORS headers
      });

      return { success: true };
    }
  }

  // Export singleton to window
  window.EB_CONNECTION = new ConnectionService();

})(window);
