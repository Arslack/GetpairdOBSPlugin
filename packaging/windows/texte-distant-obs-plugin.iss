; Installer of the Texte distant OBS plugin for Windows (PLAN.md §16), Inno Setup 6.
; Content: obs-plugin\release (`cmake --install build_x64 --prefix release`), made by the windows
; job of .github/workflows/obs-plugin.yml.
;
;   iscc /DAppVersion=1.2.3 packaging\windows\texte-distant-obs-plugin.iss
;
; Installed for every user of the PC in %ProgramData%\obs-studio\plugins\texte-distant, where OBS
; looks for plugins: administrator rights are needed. The settings of the plugin stay in the OBS
; configuration, kept on uninstall. Saved as UTF-8 with BOM for the French texts.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#define PluginFiles "..\..\obs-plugin\release\texte-distant"
; Oldest OBS the plugin is built for (obs-plugin/buildspec.json, PPA on Linux).
#define ObsMajor 31
#define ObsMinor 1

[Setup]
AppId={{F1B4364F-76BC-461C-A3C9-BE5E67BF52B1}
AppName=Texte distant OBS plugin
AppVersion={#AppVersion}
AppVerName=Texte distant OBS plugin {#AppVersion}
AppPublisher=Texte distant contributors
AppPublisherURL=https://github.com/Arslack/GetpairdOBSPlugin
AppSupportURL=https://github.com/Arslack/GetpairdOBSPlugin/issues
AppUpdatesURL=https://github.com/Arslack/GetpairdOBSPlugin/releases
DefaultDirName={commonappdata}\obs-studio\plugins\texte-distant
DisableDirPage=yes
DisableProgramGroupPage=yes
UsePreviousAppDir=no
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\..\release
OutputBaseFilename=texte-distant-obs-plugin-{#AppVersion}-windows-x64-setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; OBS holds the DLL while it runs: the installer offers to close it.
CloseApplications=yes
RestartApplications=no
; Outside bin\ and data\, the only folders OBS reads.
UninstallFilesDir={app}\uninstall
Uninstallable=yes

[Languages]
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
fr.ObsMissing=OBS Studio n'est pas installé sur ce PC. Le plugin sera utilisable une fois OBS installé (version %1 ou plus récente).%n%nContinuer ?
en.ObsMissing=OBS Studio is not installed on this PC. The plugin will work once OBS is installed (version %1 or newer).%n%nContinue?
fr.ObsTooOld=OBS Studio %1 est installé ; le plugin demande la version %2 ou plus récente : mettez OBS à jour, sinon il ne chargera pas le plugin.%n%nContinuer ?
en.ObsTooOld=OBS Studio %1 is installed; the plugin needs version %2 or newer: update OBS, otherwise it will not load the plugin.%n%nContinue?
fr.Restart=Relancez OBS : la source « Texte distant » et le menu Outils → Texte distant… apparaissent.
en.Restart=Restart OBS: the “Texte distant” source and the Tools → Texte distant… menu appear.

[InstallDelete]
; Files of an earlier version that this one no longer has.
Type: filesandordirs; Name: "{app}\bin"
Type: filesandordirs; Name: "{app}\data"

[Files]
Source: "{#PluginFiles}\*"; DestDir: "{app}"; Excludes: "*.pdb"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\obs-plugin\LICENSE"; DestDir: "{app}"; Flags: ignoreversion

[Code]
// "31.1.1.0" -> 31 and 1.
procedure ReadVersion(Text: String; var Major, Minor: Integer);
var
  P: Integer;
begin
  P := Pos('.', Text);
  Major := StrToIntDef(Copy(Text, 1, P - 1), 0);
  Delete(Text, 1, P);
  P := Pos('.', Text);
  if P = 0 then P := Length(Text) + 1;
  Minor := StrToIntDef(Copy(Text, 1, P - 1), 0);
end;

// Folder of OBS Studio, from its installer ('' when not installed).
function ObsFolder: String;
begin
  if not RegQueryStringValue(HKLM64, 'SOFTWARE\OBS Studio', '', Result) then
    Result := '';
end;

// Warns, without blocking, when OBS is missing or too old for the plugin.
function InitializeSetup: Boolean;
var
  Folder, Version, Needed: String;
  Major, Minor: Integer;
begin
  Result := True;
  if WizardSilent then Exit;
  Needed := '{#ObsMajor}.{#ObsMinor}';
  Folder := ObsFolder;
  if (Folder = '') or not FileExists(Folder + '\bin\64bit\obs64.exe') then
  begin
    Result := MsgBox(FmtMessage(CustomMessage('ObsMissing'), [Needed]), mbConfirmation, MB_YESNO) = IDYES;
    Exit;
  end;
  if GetVersionNumbersString(Folder + '\bin\64bit\obs64.exe', Version) then
  begin
    ReadVersion(Version, Major, Minor);
    if (Major < {#ObsMajor}) or ((Major = {#ObsMajor}) and (Minor < {#ObsMinor})) then
      Result := MsgBox(FmtMessage(CustomMessage('ObsTooOld'), [Version, Needed]), mbConfirmation, MB_YESNO) = IDYES;
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpFinished then
    WizardForm.FinishedLabel.Caption := WizardForm.FinishedLabel.Caption + #13#10#13#10 + CustomMessage('Restart');
end;
