; Inno Setup 6 Script for Local-AI-Workstation-Setup.exe
[Setup]
AppName=Local AI Workstation Hub
AppVersion=1.0.0
DefaultDirName=D:\AI-Workstation-Hub
DefaultGroupName=Local AI Workstation Hub
OutputDir=..\..\..\release
OutputBaseFilename=Local-AI-Workstation-Setup
Compression=lzma2/normal
SolidCompression=yes
PrivilegesRequired=lowest

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Additional icons:"
Name: "startmenu"; Description: "Create a Start &Menu shortcut"; GroupDescription: "Additional icons:"

[Files]
Source: "..\..\..\portable-dist\Local-AI-Workstation-Hub\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Local AI Workstation Hub"; Filename: "{app}\START-WORKSTATION.bat"; Tasks: startmenu
Name: "{autodesktop}\Local AI Workstation Hub"; Filename: "{app}\START-WORKSTATION.bat"; Tasks: desktopicon

[Run]
Filename: "{app}\INSTALL-WORKSTATION.bat"; Parameters: "/nolaunch"; Flags: runhidden waituntilterminated; Description: "Verify isolated Node.js 22 and FFmpeg runtimes"
Filename: "{app}\START-WORKSTATION.bat"; Flags: nowait postinstall skipifsilent; Description: "Launch Local AI Workstation Hub"

[UninstallDelete]
; Preserves Workspaces, Models, Output, and Data unless user explicitly deletes them
Type: filesandordirs; Name: "{app}\Cache"
