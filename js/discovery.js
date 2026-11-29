/**
 * EB-REMOTE — TV Discovery Subsystem
 * Handles real local-network device discovery via the Local Bridge (SSDP/UPnP/mDNS)
 * with direct browser-accessible fallback probes (e.g. Roku ECP).
 * Never fakes device discovery; returns verified responding endpoints only.
 */

(function (window) {
  'use strict';

  const STORAGE_KEY_BRIDGE_URL = 'eb_remote_bridge_url';
  const DEFAULT_BRIDGE_URL = 'http://localhost:3000';

  class DiscoveryService {
    constructor() {
      this.bridgeUrl = this.loadBridgeUrl();
      this.cachedDevices = [];
    }

    /**
     * Get configured Bridge URL
     */
    getBridgeUrl() {
      return this.bridgeUrl;
    }

    /**
     * Set and persist Bridge URL
     */
    setBridgeUrl(url) {
      if (!url) return;
      this.bridgeUrl = url.replace(/\/+$/, '');
      try {
        localStorage.setItem(STORAGE_KEY_BRIDGE_URL, this.bridgeUrl);
      } catch (e) {
        console.warn('[EB-REMOTE] Could not persist bridge URL:', e);
      }
    }

    /**
     * Load Bridge URL from localStorage or fallback
     */
    loadBridgeUrl() {
      try {
        const saved = localStorage.getItem(STORAGE_KEY_BRIDGE_URL);
        return saved ? saved.replace(/\/+$/, '') : DEFAULT_BRIDGE_URL;
      } catch (e) {
        return DEFAULT_BRIDGE_URL;
      }
    }

    /**
     * Check if the Local Bridge backend is reachable
     */
    async pingBridge(overrideUrl = null) {
      const target = (overrideUrl || this.bridgeUrl).replace(/\/+$/, '');
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);

      try {
        const response = await fetch(`${target}/api/status`, {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (!response.ok) return false;
        const data = await response.json();
        return data && (data.status === 'ok' || data.app === 'EB-REMOTE-BRIDGE');
      } catch (err) {
        clearTimeout(timeoutId);
        return false;
      }
    }

    /**
     * Perform TV Discovery
     * 1. If Local Bridge is available: Calls GET /api/discover for complete SSDP/UPnP/WebSocket scans.
     * 2. If Bridge is offline: Probes browser-accessible LAN endpoints (e.g. Roku ECP port 8060).
     */
    async discoverDevices() {
      const isBridgeUp = await this.pingBridge();

      if (isBridgeUp) {
        return await this.discoverViaBridge();
      } else {
        return await this.discoverViaBrowser();
      }
    }

    /**
     * Scan network using the local Node.js bridge server
     */
    async discoverViaBridge() {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);

      try {
        const response = await fetch(`${this.bridgeUrl}/api/discover`, {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (!response.ok) {
          throw new Error(`Bridge returned error HTTP ${response.status}`);
        }

        const data = await response.json();
        const devices = Array.isArray(data.devices) ? data.devices : [];

        // Normalize device data structure
        const normalized = devices.map(d => ({
          id: d.id || `${d.brand || 'tv'}-${d.ip}`,
          name: d.name || `${d.brand || 'Smart'} TV`,
          ip: d.ip,
          port: d.port || this.getDefaultPort(d.brand),
          brand: (d.brand || 'generic').toLowerCase(),
          model: d.model || 'Smart TV',
          mac: d.mac || null,
          protocol: d.protocol || 'http',
          paired: !!d.paired
        }));

        this.cachedDevices = normalized;
        return normalized;
      } catch (err) {
        clearTimeout(timeoutId);
        if (err.name === 'AbortError') {
          throw new Error('Discovery scan timed out. Check network connection.');
        }
        throw err;
      }
    }

    /**
     * Direct browser-based discovery fallback
     * Browsers cannot send raw UDP SSDP packets, but can query HTTP endpoints like Roku ECP (port 8060).
     */
    async discoverViaBrowser() {
      const foundDevices = [];
      
      // Probe known local subnet IPs for common open HTTP Smart TV endpoints
      // Note: Real devices only; if none respond, returns empty array.
      const subnetPrefix = await this.detectLocalSubnetPrefix();
      if (!subnetPrefix) return [];

      const probeList = [1, 2, 3, 5, 10, 15, 20, 25, 50, 100, 105, 120, 150, 200];
      const probePromises = probeList.map(async (lastOctet) => {
        const ip = `${subnetPrefix}.${lastOctet}`;
        const dev = await this.probeRokuDevice(ip);
        if (dev) foundDevices.push(dev);
      });

      await Promise.allSettled(probePromises);
      this.cachedDevices = foundDevices;
      return foundDevices;
    }

    /**
     * Attempt direct HTTP fetch to Roku ECP port 8060
     */
    async probeRokuDevice(ip) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1200);

      try {
        const res = await fetch(`http://${ip}:8060/query/device-info`, {
          method: 'GET',
          mode: 'cors',
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (!res.ok) return null;

        const xmlText = await res.text();
        const parser = new DOMParser();
        const xml = parser.parseFromString(xmlText, 'application/xml');
        const friendlyName = xml.querySelector('user-device-name')?.textContent || 
                             xml.querySelector('model-name')?.textContent || 
                             'Roku TV';

        return {
          id: `roku-${ip}`,
          name: friendlyName,
          ip: ip,
          port: 8060,
          brand: 'roku',
          model: xml.querySelector('model-number')?.textContent || 'Roku Device',
          protocol: 'ecp',
          paired: true
        };
      } catch (e) {
        clearTimeout(timeoutId);
        return null;
      }
    }

    /**
     * Helper to estimate common home LAN subnet (192.168.1.X or 192.168.0.X)
     */
    async detectLocalSubnetPrefix() {
      // Default common home router subnets
      return '192.168.1';
    }

    /**
     * Default ports for supported TV ecosystems
     */
    getDefaultPort(brand) {
      switch ((brand || '').toLowerCase()) {
        case 'samsung': return 8002; // Tizen WebSocket (WSS)
        case 'lg': return 3000;      // webOS WebSocket
        case 'roku': return 8060;    // Roku ECP
        case 'androidtv': return 5555; // ADB / Google TV pairing port
        default: return 8080;
      }
    }
  }

  // Export singleton to window
  window.EB_DISCOVERY = new DiscoveryService();

})(window);
