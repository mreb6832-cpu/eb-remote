/**
 * EB-REMOTE — Remote Control Controller (remote.html)
 * Binds user actions to physical TV commands: D-pad, power, volume/channel rockers,
 * media controls, swipe-based touchpad gestures, keyboard input, and app shortcuts.
 */

document.addEventListener('DOMContentLoaded', () => {
  // Verify active connection
  const activeDevice = window.EB_CONNECTION.getActiveDevice();
  if (!activeDevice) {
    // Never pretend a device is connected when it is not
    alert('No Smart TV connected. Redirecting to discovery page...');
    window.location.href = 'index.html';
    return;
  }

  // DOM Elements
  const tvNameEl = document.getElementById('activeTvName');
  const tvIpEl = document.getElementById('activeTvIp');
  const tvBrandBadge = document.getElementById('activeTvBrand');
  const disconnectBtn = document.getElementById('disconnectBtn');
  const remoteNotice = document.getElementById('remoteNotice');

  // Mode View Toggles
  const modeKeypadBtn = document.getElementById('modeKeypadBtn');
  const modeTouchpadBtn = document.getElementById('modeTouchpadBtn');
  const keypadView = document.getElementById('keypadView');
  const touchpadView = document.getElementById('touchpadView');
  const touchpadSurface = document.getElementById('touchpadSurface');

  // Keyboard Drawer / Input
  const keyboardToggleBtn = document.getElementById('keyboardToggleBtn');
  const keyboardDrawer = document.getElementById('keyboardDrawer');
  const tvTextInput = document.getElementById('tvTextInput');
  const sendTextBtn = document.getElementById('sendTextBtn');
  const closeKeyboardBtn = document.getElementById('closeKeyboardBtn');

  // Initialize Screen
  initRemoteScreen();

  function initRemoteScreen() {
    // Populate active device info
    tvNameEl.textContent = activeDevice.name || 'Smart TV';
    tvIpEl.textContent = activeDevice.ip;
    tvBrandBadge.textContent = (activeDevice.brand || 'TV').toUpperCase();
    tvBrandBadge.className = `brand-badge ${(activeDevice.brand || 'generic').toLowerCase()}`;

    // Bind Button Commands
    bindRemoteButtons();

    // Bind Touchpad Gestures
    bindTouchpadGestures();

    // Bind Mode Switchers
    bindModeSwitchers();

    // Bind Keyboard Drawer
    bindKeyboardDrawer();

    // Bind Disconnect
    disconnectBtn.addEventListener('click', async () => {
      if (confirm(`Disconnect from ${activeDevice.name || activeDevice.ip}?`)) {
        await window.EB_CONNECTION.disconnect();
        window.location.href = 'index.html';
      }
    });

    // Hardware Keyboard Support
    document.addEventListener('keydown', handleHardwareKeyboard);
  }

  /**
   * Bind all data-cmd remote buttons
   */
  function bindRemoteButtons() {
    const buttons = document.querySelectorAll('[data-cmd]');
    buttons.forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        const cmd = btn.getAttribute('data-cmd');
        const param = btn.getAttribute('data-param') || null;
        triggerHaptic();
        await executeCommand(cmd, param ? { app: param } : {});
      });
    });
  }

  /**
   * Send command with feedback & error handling
   */
  async function executeCommand(command, params = {}) {
    try {
      showMiniFeedback(command);
      await window.EB_CONNECTION.sendCommand(command, params);
    } catch (err) {
      console.error('[EB-REMOTE] Command failed:', err);
      showNotice(err.message || 'Failed to send command to TV.', 'error');
    }
  }

  /**
   * Subtle vibration haptic feedback on supported mobile devices
   */
  function triggerHaptic() {
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate(15);
      } catch (e) {}
    }
  }

  /**
   * Brief visual pill indicator for command acknowledgement
   */
  function showMiniFeedback(command) {
    if (!remoteNotice) return;
    remoteNotice.textContent = `Sent: ${command.replace('_', ' ')}`;
    remoteNotice.classList.remove('hidden');
    clearTimeout(window._noticeTimer);
    window._noticeTimer = setTimeout(() => {
      remoteNotice.classList.add('hidden');
    }, 1500);
  }

  function showNotice(text, type = 'error') {
    if (!remoteNotice) return;
    remoteNotice.textContent = text;
    remoteNotice.className = `remote-notice notice-${type}`;
    remoteNotice.classList.remove('hidden');
    clearTimeout(window._noticeTimer);
    window._noticeTimer = setTimeout(() => {
      remoteNotice.classList.add('hidden');
    }, 3500);
  }

  /**
   * Touchpad swipe and tap gesture interpreter
   */
  function bindTouchpadGestures() {
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    const minSwipeDistance = 30; // Minimum px for swipe
    const maxTapDuration = 250;  // ms for tap vs swipe

    touchpadSurface.addEventListener('touchstart', (e) => {
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = Date.now();
    }, { passive: true });

    touchpadSurface.addEventListener('touchend', (e) => {
      const touch = e.changedTouches[0];
      const deltaX = touch.clientX - startX;
      const deltaY = touch.clientY - startY;
      const duration = Date.now() - startTime;

      triggerHaptic();

      // Check for tap (OK / Select)
      if (Math.abs(deltaX) < 15 && Math.abs(deltaY) < 15 && duration < maxTapDuration) {
        executeCommand('OK');
        return;
      }

      // Check for directional swipes
      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        // Horizontal Swipe
        if (Math.abs(deltaX) >= minSwipeDistance) {
          executeCommand(deltaX > 0 ? 'RIGHT' : 'LEFT');
        }
      } else {
        // Vertical Swipe
        if (Math.abs(deltaY) >= minSwipeDistance) {
          executeCommand(deltaY > 0 ? 'DOWN' : 'UP');
        }
      }
    }, { passive: true });

    // Desktop Mouse Emulation for Touchpad
    let isMouseDown = false;
    touchpadSurface.addEventListener('mousedown', (e) => {
      isMouseDown = true;
      startX = e.clientX;
      startY = e.clientY;
      startTime = Date.now();
    });

    window.addEventListener('mouseup', (e) => {
      if (!isMouseDown) return;
      isMouseDown = false;
      const deltaX = e.clientX - startX;
      const deltaY = e.clientY - startY;
      const duration = Date.now() - startTime;

      if (Math.abs(deltaX) < 10 && Math.abs(deltaY) < 10 && duration < maxTapDuration) {
        executeCommand('OK');
        return;
      }

      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        if (Math.abs(deltaX) >= minSwipeDistance) {
          executeCommand(deltaX > 0 ? 'RIGHT' : 'LEFT');
        }
      } else {
        if (Math.abs(deltaY) >= minSwipeDistance) {
          executeCommand(deltaY > 0 ? 'DOWN' : 'UP');
        }
      }
    });
  }

  /**
   * Mode view switcher (Keypad vs Touchpad)
   */
  function bindModeSwitchers() {
    modeKeypadBtn.addEventListener('click', () => {
      modeKeypadBtn.classList.add('active');
      modeTouchpadBtn.classList.remove('active');
      keypadView.classList.remove('hidden');
      touchpadView.classList.add('hidden');
    });

    modeTouchpadBtn.addEventListener('click', () => {
      modeTouchpadBtn.classList.add('active');
      modeKeypadBtn.classList.remove('active');
      keypadView.classList.add('hidden');
      touchpadView.classList.remove('hidden');
    });
  }

  /**
   * Keyboard drawer & text sender
   */
  function bindKeyboardDrawer() {
    keyboardToggleBtn.addEventListener('click', () => {
      keyboardDrawer.classList.toggle('hidden');
      if (!keyboardDrawer.classList.contains('hidden')) {
        tvTextInput.focus();
      }
    });

    closeKeyboardBtn.addEventListener('click', () => {
      keyboardDrawer.classList.add('hidden');
    });

    sendTextBtn.addEventListener('click', () => {
      const text = tvTextInput.value;
      if (text) {
        executeCommand('KEYBOARD_INPUT', { text });
        tvTextInput.value = '';
        keyboardDrawer.classList.add('hidden');
      }
    });

    tvTextInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendTextBtn.click();
      }
    });
  }

  /**
   * Hardware keyboard arrow navigation when using desktop/laptop
   */
  function handleHardwareKeyboard(e) {
    // Ignore if typing inside an input field
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
      return;
    }

    switch (e.key) {
      case 'ArrowUp':
        e.preventDefault();
        executeCommand('UP');
        break;
      case 'ArrowDown':
        e.preventDefault();
        executeCommand('DOWN');
        break;
      case 'ArrowLeft':
        e.preventDefault();
        executeCommand('LEFT');
        break;
      case 'ArrowRight':
        e.preventDefault();
        executeCommand('RIGHT');
        break;
      case 'Enter':
        e.preventDefault();
        executeCommand('OK');
        break;
      case 'Escape':
      case 'Backspace':
        e.preventDefault();
        executeCommand('BACK');
        break;
    }
  }
});
