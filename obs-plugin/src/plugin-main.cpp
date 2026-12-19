/*
Texte distant — OBS plugin
Copyright (C) 2026 Texte distant contributors

This program is free software; you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation; either version 2 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License along
with this program. If not, see <https://www.gnu.org/licenses/>
*/

// Entry point of the plugin: the "Texte distant" source, the connection to the server, the
// menu Tools → Texte distant…, the web dock and the update check (PLAN.md §16).
#include "browser-dock.hpp"
#include "connection.hpp"
#include "core/protocol.hpp"
#include "global-settings.hpp"
#include "remote-text-source.hpp"
#include "settings-dialog.hpp"
#include "ui.hpp"
#include "update-check.hpp"

#include <ixwebsocket/IXNetSystem.h>
#include <obs-frontend-api.h>
#include <obs-module.h>
#include <plugin-support.h>

#include <QMessageBox>

#include <string>

OBS_DECLARE_MODULE()
OBS_MODULE_USE_DEFAULT_LOCALE(PLUGIN_NAME, "en-US")

MODULE_EXPORT const char *obs_module_name(void)
{
	return obs_module_text("PluginName");
}

MODULE_EXPORT const char *obs_module_description(void)
{
	return obs_module_text("PluginDescription");
}

namespace texte_distant {

namespace {

/** OBS has finished loading: the dock can be added. */
bool frontendReady = false;
/** The current refusal was already told (UI thread). */
bool refusalShown = false;

std::string language()
{
	const char *locale = obs_get_locale();
	return languageForLocale(locale ? locale : "");
}

void applySettings(const PluginSettings &settings)
{
	Connection::instance().configure(settings.connection, language());
	if (!frontendReady)
		return;
	const auto url = settings.showDock ? dockUrl(settings.connection.serverUrl) : std::nullopt;
	if (!showBrowserDock(url.value_or("")))
		obs_log(LOG_INFO, "dock not shown: open %s in a browser", url.value_or("").c_str());
}

/** The server refused the connection for good: tells the user once, without blocking OBS. */
void warnRejected(const ConnectionStatus &status)
{
	auto *window = static_cast<QWidget *>(obs_frontend_get_main_window());
	auto *box = new QMessageBox(QMessageBox::Warning, uiText("Rejected.Title"),
				    uiText("Rejected.Text").arg(QString::fromStdString(status.detail)), QMessageBox::Ok,
				    window);
	box->setAttribute(Qt::WA_DeleteOnClose);
	box->setModal(false);
	box->show();
}

/** Settings dialog, and a message once per refusal. UI thread, OBS loaded. */
void showStatus(const ConnectionStatus &status)
{
	showConnectionStatus(status);
	const bool rejected = status.state == ConnectionStatus::State::Rejected;
	if (rejected && !refusalShown)
		warnRejected(status);
	refusalShown = rejected;
}

/** Network thread → UI thread. Before OBS has loaded, FINISHED_LOADING shows the status. */
void onStatusChanged(const ConnectionStatus &status)
{
	runOnUi([status] {
		if (frontendReady)
			showStatus(status);
	});
}

void openSettings(void *)
{
	openSettingsDialog(applySettings);
}

void onFrontendEvent(obs_frontend_event event, void *)
{
	switch (event) {
	case OBS_FRONTEND_EVENT_FINISHED_LOADING: {
		frontendReady = true;
		const PluginSettings settings = loadPluginSettings();
		applySettings(settings);
		// Refused while OBS was loading: told now that the window is there.
		showStatus(Connection::instance().status());
		if (settings.checkUpdates)
			startUpdateCheck(settings.ignoredVersion);
		break;
	}
	case OBS_FRONTEND_EVENT_EXIT:
		frontendReady = false;
		Connection::instance().setOnStatusChanged(nullptr);
		stopUpdateCheck();
		stopBrowserDock();
		break;
	default:
		break;
	}
}

} // namespace

} // namespace texte_distant

bool obs_module_load(void)
{
	using namespace texte_distant;
	ix::initNetSystem();
	registerRemoteTextSource();
	Connection::instance().setOnStatusChanged(onStatusChanged);
	// Connects at once: the values are there when the scenes are loaded.
	applySettings(loadPluginSettings());
	obs_frontend_add_tools_menu_item(obs_module_text("Menu.Settings"), openSettings, nullptr);
	obs_frontend_add_event_callback(onFrontendEvent, nullptr);
	obs_log(LOG_INFO, "plugin loaded (version %s)", PLUGIN_VERSION);
	return true;
}

void obs_module_unload(void)
{
	using namespace texte_distant;
	obs_frontend_remove_event_callback(onFrontendEvent, nullptr);
	stopUpdateCheck();
	Connection::instance().stop();
	ix::uninitNetSystem();
	obs_log(LOG_INFO, "plugin unloaded");
}
