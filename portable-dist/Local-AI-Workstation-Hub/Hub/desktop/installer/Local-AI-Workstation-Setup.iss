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
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Additional icons:"; Flags: unchecked
Name: "startmenu"; Description: "Create a Start &Menu shortcut"; GroupDescription: "Additional icons:"

[Files]
Source: "..\..\..\portable-dist\Local-AI-Workstation-Hub\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Local AI Workstation Hub"; Filename: "{app}\START-WORKSTATION.bat"; Tasks: startmenu
Name: "{autodesktop}\Local AI Workstation Hub"; Filename: "{app}\START-WORKSTATION.bat"; Tasks: desktopicon

[UninstallDelete]
; Preserves Workspaces, Models, Output, and Data unless user explicitly deletes them
Type: filesandordirs; Name: "{app}\Cache"
