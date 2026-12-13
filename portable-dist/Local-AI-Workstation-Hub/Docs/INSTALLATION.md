# Installation Guide

## 1-Click Windows Installation
Run `INSTALL-WORKSTATION.bat` inside the extracted folder (or double-click `Local-AI-Workstation-Setup.cmd`). It verifies Node.js 22+ and FFmpeg (installing portable runtimes into `Runtime\` if missing), creates Desktop/Start Menu shortcuts, registers Windows Apps & Features uninstaller, and launches `http://127.0.0.1:8765`.

## Native .exe Compiler (Optional)
Run `Hub\desktop\installer\BUILD-WINDOWS-EXE.bat` on Windows to compile a standalone `Local-AI-Workstation-Setup.exe`.