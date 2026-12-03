#include "browser-dock.hpp"

#include <obs-frontend-api.h>
#include <plugin-support.h>

#include "third-party/obs-browser/browser-panel.hpp"

namespace texte_distant {

namespace {

constexpr const char *kDockId = "texte-distant-dock";

QCef *browser()
{
	static QCef *cef = nullptr;
	static bool tried = false;
	if (!tried) {
		tried = true;
		cef = obs_browser_init_panel();
		if (cef && !cef->init_browser()) {
			delete cef;
			cef = nullptr;
		}
		if (cef)
			cef->wait_for_browser_init();
		else
			obs_log(LOG_INFO, "OBS browser panel not available: no dock");
	}
	return cef;
}

/** Address shown in the dock, empty when there is none. */
std::string &shownUrl()
{
	static std::string url;
	return url;
}

} // namespace

bool showBrowserDock(const std::string &url)
{
	if (url == shownUrl())
		return true;
	if (!shownUrl().empty()) {
		obs_frontend_remove_dock(kDockId);
		shownUrl().clear();
	}
	if (url.empty())
		return true;
	QCef *cef = browser();
	if (!cef)
		return false;
	QWidget *widget = cef->create_widget(nullptr, url);
	if (!widget)
		return false;
	widget->setMinimumSize(280, 200);
	// OBS owns the widget from here and keeps the size and place of the dock.
	if (!obs_frontend_add_dock_by_id(kDockId, obs_module_text("Dock.Title"), widget)) {
		delete widget;
		return false;
	}
	shownUrl() = url;
	return true;
}

} // namespace texte_distant
