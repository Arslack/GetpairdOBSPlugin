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
; Command of the server: node.exe running the bundle.
#define ServerCmd 'Filename: "{app}\node.exe"; Parameters: """{app}\texte-distant.cjs"""; WorkingDir: "{app}"'
; Opens the dock at the port of server.env (waits for a server still starting): no port here.
#define DockCmd 'Filename: "{app}\node.exe"; Parameters: """{app}\texte-distant.cjs"" --open-dock"; WorkingDir: "{app}"'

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
fr.PortTitle=Port du serveur
en.PortTitle=Server port
fr.PortDescription=Adresse du dock : http://127.0.0.1:<port>/dock/
en.PortDescription=Address of the dock: http://127.0.0.1:<port>/dock/
fr.PortPrompt=Port sur lequel le serveur écoute (8787 par défaut), enregistré dans %1. Le plugin OBS doit utiliser le même.
en.PortPrompt=Port the server listens on (8787 by default), saved in %1. The OBS plugin must use the same one.
fr.Port=Port :
en.Port=Port:
fr.InvalidPort=Le port doit être un nombre entre 1 et 65535.
en.InvalidPort=The port must be a number between 1 and 65535.

[Tasks]
Name: "startup"; Description: "{cm:StartAtLogin}"
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#AppFiles}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{cm:Server}"; {#ServerCmd}
Name: "{userstartup}\{cm:Server}"; {#ServerCmd}; Flags: runminimized; Tasks: startup
Name: "{autodesktop}\{cm:Server}"; {#ServerCmd}; Tasks: desktopicon
Name: "{group}\{cm:Dock}"; {#DockCmd}; Flags: runminimized
Name: "{autodesktop}\{cm:Dock}"; {#DockCmd}; Flags: runminimized; Tasks: desktopicon
Name: "{group}\{cm:UninstallProgram,Texte distant}"; Filename: "{uninstallexe}"

[Run]
{#ServerCmd}; Description: "{cm:StartNow}"; Flags: postinstall nowait skipifsilent runminimized
{#DockCmd}; Description: "{cm:OpenDock}"; Flags: postinstall nowait skipifsilent runminimized unchecked

[UninstallRun]
; Stops the server started from this folder (not other Node programs).
Filename: "powershell.exe"; Parameters: "-NoProfile -Command ""Get-Process node -ErrorAction SilentlyContinue | Where-Object {{ $_.Path -like '{code:QuotedApp}\*' } | Stop-Process -Force"""; Flags: runhidden; RunOnceId: "StopServer"

[Code]
// Folder of the program inside a single-quoted PowerShell string: ' doubled (C:\Users\O'Brien).
function QuotedApp(Param: String): String;
begin
  Result := ExpandConstant('{app}');
  StringChangeEx(Result, '''', '''''', True);
end;

const
  PortSetting = 'TEXTE_DISTANT_PORT=';

var
  PortPage: TInputQueryWizardPage;
  InitialPort: String;

// Settings file of the server (data folder, kept on uninstall).
function SettingsFile: String;
begin
  Result := ExpandConstant('{userappdata}\TexteDistant\server.env');
end;

// Port saved in server.env (its last TEXTE_DISTANT_PORT line, as for the server), or the default.
function SavedPort: String;
var
  Raw: AnsiString;
  Text, Line: String;
  P: Integer;
begin
  Result := '8787';
  if not LoadStringFromFile(SettingsFile, Raw) then Exit;
  Text := Raw;
  StringChangeEx(Text, #13, '', True);
  Text := Text + #10;
  while Text <> '' do
  begin
    P := Pos(#10, Text);
    Line := Trim(Copy(Text, 1, P - 1));
    Delete(Text, 1, P);
    // Not at the start on a first line holding the BOM of UTF-8.
    P := Pos(PortSetting, Line);
    if (P > 0) and (P <= 4) and (Pos('#', Line) <> 1) then
      Result := Trim(Copy(Line, P + Length(PortSetting), 1000));
  end;
end;

procedure InitializeWizard;
begin
  InitialPort := SavedPort;
  PortPage := CreateInputQueryPage(wpSelectTasks, CustomMessage('PortTitle'),
    CustomMessage('PortDescription'), FmtMessage(CustomMessage('PortPrompt'), [SettingsFile]));
  PortPage.Add(CustomMessage('Port'), False);
  PortPage.Values[0] := InitialPort;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Port: Integer;
begin
  Result := True;
  if CurPageID = PortPage.ID then
  begin
    Port := StrToIntDef(Trim(PortPage.Values[0]), 0);
    Result := (Port >= 1) and (Port <= 65535);
    if Result then
      PortPage.Values[0] := IntToStr(Port)
    else
      MsgBox(CustomMessage('InvalidPort'), mbError, MB_OK);
  end;
end;

// A changed port is added at the end of server.env (the last line wins, as for the server); the
// rest of the file is kept byte for byte.
procedure CurStepChanged(CurStep: TSetupStep);
var
  Line: String;
begin
  if (CurStep <> ssPostInstall) or (PortPage.Values[0] = InitialPort) then Exit;
  Line := PortSetting + PortPage.Values[0] + #13#10;
  if FileExists(SettingsFile) then
    Line := #13#10 + Line
  else
    ForceDirectories(ExtractFileDir(SettingsFile));
  SaveStringToFile(SettingsFile, Line, True);
end;
