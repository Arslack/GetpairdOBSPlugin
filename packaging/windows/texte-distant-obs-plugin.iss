; Installer of the Texte distant OBS plugin for Windows (PLAN.md §16), Inno Setup 6.
; Content: obs-plugin\release (`cmake --install build_x64 --prefix release`), made by the windows
; job of .github/workflows/obs-plugin.yml.
;
;   iscc /DAppVersion=1.2.3 /DObsMajor=31 /DObsMinor=1 packaging\windows\texte-distant-obs-plugin.iss
;
; Installed for every user of the PC in %ProgramData%\obs-studio\plugins\texte-distant, where OBS
; looks for plugins: administrator rights are needed. The settings of the plugin stay in the OBS
; configuration, kept on uninstall. Saved as UTF-8 with BOM for the French texts.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#define PluginFiles "..\..\obs-plugin\release\texte-distant"
; Oldest OBS the plugin is built for: the version of obs-plugin/buildspec.json, given by the CI.
#ifndef ObsMajor
  #define ObsMajor 31
#endif
#ifndef ObsMinor
  #define ObsMinor 1
#endif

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
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\..\release
OutputBaseFilename=texte-distant-obs-plugin-{#AppVersion}-windows-x64-setup
SolidCompression=yes
WizardStyle=modern
; Administrator rights (default) for ProgramData. OBS holds the DLL while it runs: the installer
; offers to close it (CloseApplications, default) without starting it again.
RestartApplications=no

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
fr.CloseObs=OBS Studio est ouvert et utilise le plugin : fermez OBS, puis cliquez sur OK.
en.CloseObs=OBS Studio is open and uses the plugin: close OBS, then click OK.

[InstallDelete]
; Files of an earlier version that this one no longer has.
Type: filesandordirs; Name: "{app}\bin"
Type: filesandordirs; Name: "{app}\data"

[Files]
Source: "{#PluginFiles}\*"; DestDir: "{app}"; Excludes: "*.pdb"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\obs-plugin\LICENSE"; DestDir: "{app}"; Flags: ignoreversion

[Code]
// Warns, without blocking, when OBS is missing or too old for the plugin.
function InitializeSetup: Boolean;
var
  Folder, Exe, Needed, Found: String;
  Major, Minor, Revision, Build: Word;
begin
  Result := True;
  if WizardSilent then Exit;
  Needed := '{#ObsMajor}.{#ObsMinor}';
  // Folder of OBS Studio, written by its installer.
  if not RegQueryStringValue(HKLM64, 'SOFTWARE\OBS Studio', '', Folder) then Folder := '';
  Exe := Folder + '\bin\64bit\obs64.exe';
  if (Folder = '') or not FileExists(Exe) then
    Result := MsgBox(FmtMessage(CustomMessage('ObsMissing'), [Needed]), mbConfirmation, MB_YESNO) = IDYES
  else if GetVersionComponents(Exe, Major, Minor, Revision, Build) and
    ((Major < {#ObsMajor}) or ((Major = {#ObsMajor}) and (Minor < {#ObsMinor}))) then
  begin
    // A line of [Code] must not start with "[": Inno Setup would read a section tag.
    Found := IntToStr(Major) + '.' + IntToStr(Minor);
    Result := MsgBox(FmtMessage(CustomMessage('ObsTooOld'), [Found, Needed]), mbConfirmation, MB_YESNO) = IDYES;
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpFinished then
    WizardForm.FinishedLabel.Caption := WizardForm.FinishedLabel.Caption + #13#10#13#10 + CustomMessage('Restart');
end;

// OBS is running (it holds the DLL of the plugin).
function ObsRunning: Boolean;
var
  Code: Integer;
begin
  Result := Exec(ExpandConstant('{cmd}'), '/C tasklist /FI "IMAGENAME eq obs64.exe" | "' + ExpandConstant('{sys}') + '\find.exe" /I "obs64.exe"',
    '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
end;

// The uninstaller does not close OBS (the installer does): ask for it, or the DLL would stay.
function InitializeUninstall: Boolean;
begin
  Result := True;
  while Result and not UninstallSilent and ObsRunning do
    Result := MsgBox(CustomMessage('CloseObs'), mbInformation, MB_OKCANCEL) = IDOK;
end;
