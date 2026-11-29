/**
 * EB-REMOTE — Main Application Controller (Home Page)
 * Coordinates UI interactions, discovery cycles, connection setups, and bridge settings.
 */

document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const searchTvBtn = document.getElementById('searchTvBtn');
  const searchSpinner = document.getElementById('searchSpinner');
  const radarContainer = document.getElementById('radarContainer');
  const refreshSearchBtn = document.getElementById('refreshSearchBtn');
  const discoveredList = document.getElementById('discoveredList');
  const discoveredEmpty = document.getElementById('discoveredEmpty');
  const discoveredCount = document.getElementById('discoveredCount');
  const recentsList = document.getElementById('recentsList');
  const recentsEmpty = document.getElementById('recentsEmpty');
  const clearRecentsBtn = document.getElementById('clearRecentsBtn');
  const manualConnectForm = document.getElementById('manualConnectForm');
  const manualIp = document.getElementById('manualIp');
  const manualBrand = document.getElementById('manualBrand');
  
  // Bridge & Settings Elements
  const bridgeStatusBtn = document.getElementById('bridgeStatusBtn');
  const bridgeStatusLabel = document.getElementById('bridgeStatusLabel');
  const settingsBtn = document.getElementById('settingsBtn');
  const settingsModal = document.getElementById('settingsModal');
  const closeSettingsModal = document.getElementById('closeSettingsModal');
  const bridgeConfigForm = document.getElementById('bridgeConfigForm');
  const bridgeUrlInput = document.getElementById('bridgeUrlInput');
  const testBridgeBtn = document.getElementById('testBridgeBtn');
  const bridgeTestResult = document.getElementById('bridgeTestResult');

  // Notice Banner Elements
  const noticeBanner = document.getElementById('noticeBanner');
  const noticeIcon = document.getElementById('noticeIcon');
  const noticeTitle = document.getElementById('noticeTitle');
  const noticeMessage = document.getElementById('noticeMessage');
  const noticeCloseBtn = document.getElementById('noticeCloseBtn');

  // Pairing Modal Elements
  const pairingModal = document.getElementById('pairingModal');
  const closePairingModal = document.getElementById('closePairingModal');
  const pairingForm = document.getElementById('pairingForm');
  const pairingPinInput = document.getElementById('pairingPinInput');
  const pairingPrompt = document.getElementById('pairingPrompt');

  let isSearching = false;
  let pendingDeviceToPair = null;

  // Initialize
  init();

  async function init() {
    // Populate saved bridge URL
    bridgeUrlInput.value = window.EB_DISCOVERY.getBridgeUrl();

    // Check Bridge Connectivity
    checkBridgeStatus();

    // Render Recent Devices
    renderRecentDevices();

    // Bind Event Listeners
    setupEventListeners();
  }

  function setupEventListeners() {
    // Search Buttons
    searchTvBtn.addEventListener('click', handleStartSearch);
    refreshSearchBtn.addEventListener('click', handleStartSearch);

    // Bridge Status & Settings Modal
    bridgeStatusBtn.addEventListener('click', openSettingsModal);
    settingsBtn.addEventListener('click', openSettingsModal);
    closeSettingsModal.addEventListener('click', closeSettings);
    settingsModal.addEventListener('click', (e) => {
      if (e.target === settingsModal) closeSettings();
    });

    // Bridge Config Submit
    bridgeConfigForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const newUrl = bridgeUrlInput.value.trim().replace(/\/+$/, '');
      window.EB_DISCOVERY.setBridgeUrl(newUrl);
      closeSettings();
      showNotice('Bridge Updated', `Configured bridge to ${newUrl}`, 'info');
      checkBridgeStatus();
    });

    // Test Bridge Button
    testBridgeBtn.addEventListener('click', async () => {
      bridgeTestResult.textContent = 'Testing...';
      bridgeTestResult.style.color = '#8b9bb4';
      const url = bridgeUrlInput.value.trim().replace(/\/+$/, '');
      const isOnline = await window.EB_DISCOVERY.pingBridge(url);
      if (isOnline) {
        bridgeTestResult.textContent = '✓ Bridge Online';
        bridgeTestResult.style.color = '#00ffaa';
      } else {
        bridgeTestResult.textContent = '✗ Offline / Unreachable';
        bridgeTestResult.style.color = '#ff3366';
      }
    });

    // Manual Direct Connect
    manualConnectForm.addEventListener('submit', handleManualConnect);

    // Clear Recents
    clearRecentsBtn.addEventListener('click', () => {
      window.EB_CONNECTION.clearRecentDevices();
      renderRecentDevices();
    });

    // Notice Close
    noticeCloseBtn.addEventListener('click', hideNotice);

    // Pairing Modal Close
    closePairingModal.addEventListener('click', closePairing);
    pairingModal.addEventListener('click', (e) => {
      if (e.target === pairingModal) closePairing();
    });

    // Pairing Form Submit
    pairingForm.addEventListener('submit', handlePairingSubmit);
  }

  /**
   * Check Local Bridge Health Status
   */
  async function checkBridgeStatus() {
    const isOnline = await window.EB_DISCOVERY.pingBridge();
    if (isOnline) {
      bridgeStatusBtn.classList.remove('status-disconnected');
      bridgeStatusBtn.classList.add('status-connected');
      bridgeStatusLabel.textContent = 'Bridge: Online';
    } else {
      bridgeStatusBtn.classList.remove('status-connected');
      bridgeStatusBtn.classList.add('status-disconnected');
      bridgeStatusLabel.textContent = 'Bridge: Offline';
    }
  }

  /**
   * Handle Search for TV Action
   */
  async function handleStartSearch() {
    if (isSearching) return;
    setSearchingState(true);
    hideNotice();

    try {
      // Check bridge status before searching
      const bridgeOnline = await window.EB_DISCOVERY.pingBridge();
      if (!bridgeOnline) {
        showNotice(
          'Local Bridge Offline',
          'Browsers block raw UDP/SSDP network scans. Start the Node.js local bridge in "server/" (node server.js) for auto-discovery, or connect directly using IP address below.',
          'warning'
        );
      }

      // Execute discovery
      const devices = await window.EB_DISCOVERY.discoverDevices();
      renderDiscoveredDevices(devices);

      if (devices.length === 0 && bridgeOnline) {
        showNotice(
          'No Devices Found',
          'No compatible Smart TVs responded on this Wi-Fi network. Ensure your TV is turned ON and connected to the same subnet/router.',
          'info'
        );
      }
    } catch (err) {
      console.error('[EB-REMOTE] Discovery error:', err);
      showNotice('Discovery Error', err.message || 'Failed to scan local network.', 'error');
    } finally {
      setSearchingState(false);
    }
  }

  /**
   * Update UI during search
   */
  function setSearchingState(active) {
    isSearching = active;
    if (active) {
      radarContainer.classList.add('radar-scanning');
      searchSpinner.classList.remove('hidden');
      searchTvBtn.querySelector('.btn-text').textContent = 'SCANNING NETWORK...';
      searchTvBtn.disabled = true;
    } else {
      radarContainer.classList.remove('radar-scanning');
      searchSpinner.classList.add('hidden');
      searchTvBtn.querySelector('.btn-text').textContent = 'SEARCH FOR TV';
      searchTvBtn.disabled = false;
    }
  }

  /**
   * Render Discovered Devices List
   */
  function renderDiscoveredDevices(devices) {
    discoveredCount.textContent = devices.length;

    if (!devices || devices.length === 0) {
      discoveredList.innerHTML = '';
      discoveredList.appendChild(discoveredEmpty);
      discoveredEmpty.classList.remove('hidden');
      return;
    }

    discoveredEmpty.classList.add('hidden');
    discoveredList.innerHTML = '';

    devices.forEach((device) => {
      const card = createDeviceCard(device);
      discoveredList.appendChild(card);
    });
  }

  /**
   * Render Recent Devices from Storage
   */
  function renderRecentDevices() {
    const recents = window.EB_CONNECTION.getRecentDevices();
    if (!recents || recents.length === 0) {
      recentsList.innerHTML = '';
      recentsList.appendChild(recentsEmpty);
      recentsEmpty.classList.remove('hidden');
      return;
    }

    recentsEmpty.classList.add('hidden');
    recentsList.innerHTML = '';

    recents.forEach((device) => {
      const card = createDeviceCard(device, true);
      recentsList.appendChild(card);
    });
  }

  /**
   * Construct DOM Card for a Device
   */
  function createDeviceCard(device, isRecent = false) {
    const card = document.createElement('div');
    card.className = 'device-card';

    const brandClass = (device.brand || 'generic').toLowerCase();
    const brandName = getBrandDisplayName(device.brand);

    card.innerHTML = `
      <div class="device-left">
        <div class="device-icon-wrap">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="2" y="7" width="20" height="15" rx="2"></rect>
            <polyline points="17 2 12 7 7 2"></polyline>
          </svg>
        </div>
        <div class="device-info">
          <h4>${escapeHtml(device.name || 'Smart TV')}</h4>
          <div class="device-meta">
            <span class="device-ip">${escapeHtml(device.ip)}</span>
            <span class="brand-badge ${brandClass}">${brandName}</span>
          </div>
        </div>
      </div>
      <button class="btn-connect" data-ip="${escapeHtml(device.ip)}">
        Connect
      </button>
    `;

    const connectBtn = card.querySelector('.btn-connect');
    connectBtn.addEventListener('click', () => initiateDeviceConnection(device));

    return card;
  }

  /**
   * Handle Device Connection Initiation
   */
  async function initiateDeviceConnection(device) {
    try {
      showNotice('Connecting', `Connecting to ${device.name || device.ip}...`, 'info');

      const result = await window.EB_CONNECTION.connect(device);

      if (result.needsPairing) {
        // Show Pairing PIN Dialog
        pendingDeviceToPair = device;
        pairingPrompt.textContent = result.prompt || `Enter PIN shown on ${device.name}:`;
        pairingPinInput.value = '';
        pairingModal.classList.remove('hidden');
        pairingPinInput.focus();
        return;
      }

      if (result.success) {
        // Save to Recents & Navigate to Remote
        window.EB_CONNECTION.saveRecentDevice(device);
        window.EB_CONNECTION.setActiveDevice(device);
        window.location.href = 'remote.html';
      } else {
        throw new Error(result.error || 'Connection failed.');
      }
    } catch (err) {
      console.error('[EB-REMOTE] Connection error:', err);
      showNotice('Connection Failed', err.message || 'Unable to connect to TV.', 'error');
    }
  }

  /**
   * Handle Manual IP Form
   */
  function handleManualConnect(e) {
    e.preventDefault();
    const ip = manualIp.value.trim();
    const brand = manualBrand.value;

    if (!ip) return;

    const device = {
      id: `manual-${ip}`,
      name: `${getBrandDisplayName(brand)} (${ip})`,
      ip: ip,
      brand: brand,
      manual: true
    };

    initiateDeviceConnection(device);
  }

  /**
   * Handle Pairing Code Submission
   */
  async function handlePairingSubmit(e) {
    e.preventDefault();
    const pin = pairingPinInput.value.trim();
    if (!pin || !pendingDeviceToPair) return;

    try {
      const result = await window.EB_CONNECTION.confirmPairing(pendingDeviceToPair, pin);
      if (result.success) {
        closePairing();
        window.EB_CONNECTION.saveRecentDevice(pendingDeviceToPair);
        window.EB_CONNECTION.setActiveDevice(pendingDeviceToPair);
        window.location.href = 'remote.html';
      } else {
        alert(result.error || 'Invalid PIN code. Please retry.');
      }
    } catch (err) {
      alert(err.message || 'Pairing confirmation failed.');
    }
  }

  function openSettingsModal() {
    settingsModal.classList.remove('hidden');
    bridgeTestResult.textContent = '';
  }

  function closeSettings() {
    settingsModal.classList.add('hidden');
  }

  function closePairing() {
    pairingModal.classList.add('hidden');
    pendingDeviceToPair = null;
  }

  function showNotice(title, message, type = 'info') {
    noticeBanner.className = `notice-banner notice-${type}`;
    noticeTitle.textContent = title;
    noticeMessage.textContent = message;
    noticeBanner.classList.remove('hidden');
  }

  function hideNotice() {
    noticeBanner.classList.add('hidden');
  }

  function getBrandDisplayName(brand) {
    switch ((brand || '').toLowerCase()) {
      case 'samsung': return 'Samsung';
      case 'lg': return 'LG webOS';
      case 'roku': return 'Roku';
      case 'androidtv': return 'Android TV';
      default: return 'Smart TV';
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
});

