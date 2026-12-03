#include "update-check.hpp"

#include "core/version.hpp"
#include "global-settings.hpp"
#include "ui-text.hpp"

#include <ixwebsocket/IXHttpClient.h>
#include <obs-frontend-api.h>
#include <obs-module.h>
#include <plugin-support.h>

#include <QDesktopServices>
#include <QMessageBox>
#include <QPushButton>
#include <QUrl>

#include <atomic>
#include <string>
#include <thread>

namespace texte_distant {

namespace {

constexpr const char *kLatestRelease = "https://api.github.com/repos/Arslack/GetpairdOBSPlugin/releases/latest";
constexpr const char *kReleasePage = "https://github.com/Arslack/GetpairdOBSPlugin/releases/tag/";

std::thread worker;
std::atomic<bool> stopped{false};

void offer(const std::string &tag)
{
	if (stopped)
		return;
	auto *window = static_cast<QWidget *>(obs_frontend_get_main_window());
	QMessageBox box(window);
	box.setIcon(QMessageBox::Information);
	box.setWindowTitle(uiText("Update.Title"));
	box.setText(uiText("Update.Text").arg(QString::fromStdString(tag), QString::fromUtf8(PLUGIN_VERSION)));
	QPushButton *download = box.addButton(uiText("Update.Download"), QMessageBox::AcceptRole);
	QPushButton *ignore = box.addButton(uiText("Update.Ignore"), QMessageBox::DestructiveRole);
	box.addButton(uiText("Update.Later"), QMessageBox::RejectRole);
	box.exec();
	if (box.clickedButton() == download) {
		QDesktopServices::openUrl(QUrl(QString::fromStdString(kReleasePage + tag)));
	} else if (box.clickedButton() == ignore) {
		PluginSettings settings = loadPluginSettings();
		settings.ignoredVersion = tag;
		savePluginSettings(settings);
	}
}

void check(std::string ignoredVersion)
{
	ix::HttpClient client;
	auto request = client.createRequest();
	request->connectTimeout = 10;
	request->transferTimeout = 10;
	request->extraHeaders["User-Agent"] = std::string("texte-distant-obs-plugin/") + PLUGIN_VERSION;
	request->extraHeaders["Accept"] = "application/vnd.github+json";
	const auto response = client.get(kLatestRelease, request);
	if (!response || response->statusCode != 200) {
		obs_log(LOG_INFO, "update check: no answer (%d)", response ? response->statusCode : 0);
		return;
	}
	const auto tag = releaseTag(response->body);
	if (!tag || !isNewerVersion(*tag, PLUGIN_VERSION) || *tag == ignoredVersion)
		return;
	obs_log(LOG_INFO, "release %s available", tag->c_str());
	auto *copy = new std::string(*tag);
	obs_queue_task(
		OBS_TASK_UI,
		[](void *data) {
			auto *found = static_cast<std::string *>(data);
			offer(*found);
			delete found;
		},
		copy, false);
}

} // namespace

void startUpdateCheck()
{
	if (worker.joinable())
		return;
	worker = std::thread(check, loadPluginSettings().ignoredVersion);
}

void stopUpdateCheck()
{
	stopped = true;
	if (worker.joinable())
		worker.join();
}

} // namespace texte_distant
