; Installer of the Texte distant server for Windows (PLAN.md §17), Inno Setup 6.
; Content: release\server\app (Node runtime + bundled server + dock + profiles), made by
; `node packaging/build-server.js` on Windows.
;
;   iscc /DAppVersion=1.2.3 packaging\windows\texte-distant.iss
;
; Installed for the current user (no administrator rights). Data and settings (server.env) stay
; in %APPDATA%\TexteDistant, kept on uninstall. Saved as UTF-8 with BOM for the French texts.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#define AppFiles "..\..\release\server\app"
#define DockUrl "http://127.0.0.1:8787/dock/"
; Command of the server: node.exe running the bundle.
#define ServerCmd 'Filename: "{app}\node.exe"; Parameters: """{app}\texte-distant.cjs"""; WorkingDir: "{app}"'

[Setup]
AppId={{6B0E4D52-7C1A-4E5B-9B8E-3F1D2C7A9E41}
AppName=Texte distant
AppVersion={#AppVersion}
AppVerName=Texte distant {#AppVersion}
AppPublisher=Texte distant contributors
AppPublisherURL=https://github.com/Arslack/GetpairdOBSPlugin
AppSupportURL=https://github.com/Arslack/GetpairdOBSPlugin/issues
AppUpdatesURL=https://github.com/Arslack/GetpairdOBSPlugin/releases
DefaultDirName={autopf}\Texte distant
DefaultGroupName=Texte distant
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\..\release
OutputBaseFilename=texte-distant-server-{#AppVersion}-windows-x64-setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
UninstallDisplayIcon={app}\node.exe

[Languages]
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
fr.Server=Texte distant (serveur)
en.Server=Texte distant (server)
fr.Dock=Texte distant (dock)
en.Dock=Texte distant (dock)
fr.StartAtLogin=Lancer le serveur à l'ouverture de la session Windows
en.StartAtLogin=Start the server when the Windows session opens
fr.StartNow=Lancer le serveur maintenant
en.StartNow=Start the server now
fr.OpenDock=Ouvrir le dock dans le navigateur
en.OpenDock=Open the dock in the browser

[Tasks]
Name: "startup"; Description: "{cm:StartAtLogin}"
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#AppFiles}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[INI]
; Shortcut to the dock: an Internet shortcut opened by the default browser.
Filename: "{group}\{cm:Dock}.url"; Section: "InternetShortcut"; Key: "URL"; String: "{#DockUrl}"
Filename: "{autodesktop}\{cm:Dock}.url"; Section: "InternetShortcut"; Key: "URL"; String: "{#DockUrl}"; Tasks: desktopicon

[Icons]
Name: "{group}\{cm:Server}"; {#ServerCmd}
Name: "{userstartup}\{cm:Server}"; {#ServerCmd}; Flags: runminimized; Tasks: startup
Name: "{autodesktop}\{cm:Server}"; {#ServerCmd}; Tasks: desktopicon
Name: "{group}\{cm:UninstallProgram,Texte distant}"; Filename: "{uninstallexe}"

[Run]
{#ServerCmd}; Description: "{cm:StartNow}"; Flags: postinstall nowait skipifsilent runminimized
Filename: "{#DockUrl}"; Description: "{cm:OpenDock}"; Flags: postinstall shellexec nowait skipifsilent unchecked

[UninstallRun]
; Stops the server started from this folder (not other Node programs).
Filename: "powershell.exe"; Parameters: "-NoProfile -Command ""Get-Process node -ErrorAction SilentlyContinue | Where-Object {{ $_.Path -like '{code:QuotedApp}\*' } | Stop-Process -Force"""; Flags: runhidden; RunOnceId: "StopServer"

[UninstallDelete]
Type: files; Name: "{group}\{cm:Dock}.url"
Type: files; Name: "{autodesktop}\{cm:Dock}.url"

[Code]
// Folder of the program inside a single-quoted PowerShell string: ' doubled (C:\Users\O'Brien).
function QuotedApp(Param: String): String;
begin
  Result := ExpandConstant('{app}');
  StringChangeEx(Result, '''', '''''', True);
end;
