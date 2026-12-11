# Build Instructions

1. Frontend: `npm install && npm run build`
2. Copy `dist/` into `Hub/frontend/`
3. Python Backend: `pip install -r Hub/backend/requirements.txt` into isolated `Runtime/Python`
4. Desktop Shell (Windows 11): `cd Hub/desktop && cargo tauri build`
5. Installer: Compile `Hub/desktop/installer/Local-AI-Workstation-Setup.iss` with Inno Setup 6.