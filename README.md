# EB-REMOTE — Smart TV Remote Control PWA & Local Bridge

**EB-REMOTE** is a modern, responsive Smart TV remote control application and Progressive Web App (PWA) built with an electric blue neon dark aesthetic (`#030819`). It enables real device discovery over local Wi-Fi and instant, lag-free remote control for Roku, Samsung Tizen, LG webOS, and Android TV.

---

## 🚀 Key Features

- **Real TV Discovery**: Scans your local network via real SSDP/UPnP M-SEARCH multicast probes and HTTP device endpoints (no simulated or fake devices).
- **Comprehensive Remote Controls**:
  - D-Pad navigation (Up, Down, Left, Right, Center OK)
  - Power toggle with active status
  - Volume Up/Down & Mute
  - Channel Up/Down rockers
  - Media playback controls (Play/Pause, Rewind, Fast-Forward)
  - Quick App shortcuts (Netflix, YouTube, Prime Video, Spotify)
  - Interactive Touchpad gesture mode (swipe to navigate, tap for OK)
  - On-screen keyboard input drawer for search queries
- **Progressive Web App (PWA)**: Installable directly to the home screen on iPhone, iPad, Android, and desktop browsers with full offline shell caching.
- **Direct IP Connection**: Direct connection mode for TVs with known local IP addresses.
- **Local Bridge Architecture**: A lightweight Node.js/Express companion bridge that overcomes browser sandboxing to handle raw UDP SSDP discovery and TV WebSocket protocols.

---

## 📁 Repository File Structure

```text
eb-remote/
├── index.html            # TV Discovery & Home Screen
├── remote.html           # Full Remote Control Interface
├── manifest.json         # PWA Manifest & App Configuration
├── sw.js                 # Service Worker (offline shell & network router)
├── README.md             # Complete Documentation & Setup Guide
├── css/
│   └── style.css         # Complete Dark Neon Design System
├── js/
│   ├── app.js            # Home Page UI & Lifecycle Controller
│   ├── discovery.js      # Device Discovery Subsystem
│   ├── connection.js     # TV State, Storage & Protocol Dispatcher
│   └── remote.js         # Remote Control & Touchpad Controller
├── icons/
│   └── icon.svg          # High-resolution PWA App Vector Icon
└── server/
    ├── package.json      # Node.js Bridge Dependencies
    └── server.js         # Express Local Bridge (SSDP / WebSockets)
