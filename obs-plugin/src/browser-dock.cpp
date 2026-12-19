#include "browser-dock.hpp"

#include <obs-frontend-api.h>
#include <plugin-support.h>

#include <QTimer>

#include "third-party/obs-browser/browser-panel.hpp"

namespace texte_distant {

namespace {

constexpr const char *kDockId = "texte-distant-dock";
/** A starting browser is checked every half second, for at most one minute. */
constexpr int kBrowserPollMs = 500;
constexpr int kBrowserMaxPolls = 120;

enum class Browser { Unknown, Starting, Ready, Missing };

/** Browser panel of obs-browser, created on first use. */
QCef *cef = nullptr;
Browser browser = Browser::Unknown;
QTimer *browserTimer = nullptr;
int browserPolls = 0;

/** Address asked for by the last call, and address shown in the dock; empty when there is none. */
std::string wantedUrl;
std::string shownUrl;

void stopBrowserTimer()
{
	if (!browserTimer)
		return;
	browserTimer->stop();
	// May run from the timer's own signal.
	browserTimer->deleteLater();
	browserTimer = nullptr;
}

/** Adds the dock at `wantedUrl`, not empty. The browser is ready. */
bool addDock()
{
	QWidget *widget = cef->create_widget(nullptr, wantedUrl);
	if (!widget)
		return false;
	widget->setMinimumSize(280, 200);
	// OBS owns the widget from here and keeps the size and place of the dock.
	if (!obs_frontend_add_dock_by_id(kDockId, obs_module_text("Dock.Title"), widget)) {
		delete widget;
		return false;
	}
	shownUrl = wantedUrl;
	return true;
}

/** Waits for the browser without blocking OBS, then adds the dock wanted at that time. */
void pollBrowser()
{
	if (cef->initialized()) {
		stopBrowserTimer();
		browser = Browser::Ready;
		if (!wantedUrl.empty() && !addDock())
			obs_log(LOG_INFO, "dock not shown: open %s in a browser", wantedUrl.c_str());
		return;
	}
	if (++browserPolls < kBrowserMaxPolls)
		return;
	stopBrowserTimer();
	browser = Browser::Missing;
	obs_log(LOG_WARNING, "OBS browser panel did not start: no dock");
}

/** Starts the browser of obs-browser once. */
void startBrowser()
{
	if (browser != Browser::Unknown)
		return;
	cef = obs_browser_init_panel();
	if (!cef) {
		browser = Browser::Missing;
		obs_log(LOG_INFO, "OBS browser panel not available: no dock");
		return;
	}
	// false is not an error: obs-browser has just started the browser, which is not ready yet.
	if (cef->init_browser()) {
		browser = Browser::Ready;
		return;
	}
	// Never wait_for_browser_init() here: on Linux obs-browser starts the browser on this thread.
	browser = Browser::Starting;
	browserTimer = new QTimer();
	QObject::connect(browserTimer, &QTimer::timeout, browserTimer, pollBrowser);
	browserTimer->start(kBrowserPollMs);
}

} // namespace

bool showBrowserDock(const std::string &url)
{
	wantedUrl = url;
	if (url == shownUrl)
		return true;
	if (!shownUrl.empty()) {
		obs_frontend_remove_dock(kDockId);
		shownUrl.clear();
	}
	if (url.empty())
		return true;
	startBrowser();
	switch (browser) {
	case Browser::Ready:
		return addDock();
	case Browser::Starting:
		return true;
	default:
		return false;
	}
}

void stopBrowserDock()
{
	stopBrowserTimer();
}

} // namespace texte_distant
