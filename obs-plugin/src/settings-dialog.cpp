#include "settings-dialog.hpp"

#include "connection.hpp"
#include "global-settings.hpp"
#include "ui.hpp"

#include <obs-frontend-api.h>

#include <QCheckBox>
#include <QDesktopServices>
#include <QDialog>
#include <QDialogButtonBox>
#include <QFormLayout>
#include <QLabel>
#include <QLineEdit>
#include <QMessageBox>
#include <QPointer>
#include <QPushButton>
#include <QUrl>
#include <QVBoxLayout>

namespace texte_distant {

namespace {

QString statusText(const ConnectionStatus &status)
{
	QString result;
	switch (status.state) {
	case ConnectionStatus::State::NotConfigured:
		return uiText("Status.NotConfigured");
	case ConnectionStatus::State::Connecting:
		return uiText("Status.Connecting");
	case ConnectionStatus::State::Connected:
		return uiText("Status.Connected").arg(QString::fromStdString(status.serverVersion));
	case ConnectionStatus::State::Disconnected:
		result = uiText("Status.Disconnected");
		break;
	case ConnectionStatus::State::Rejected:
		result = uiText("Status.Rejected");
		break;
	}
	if (!status.detail.empty())
		result += QStringLiteral(" — ") + QString::fromStdString(status.detail);
	return result;
}

QPointer<QDialog> openDialog;
/** Status line of the open dialog, updated by `showConnectionStatus`. */
QPointer<QLabel> statusLabel;

} // namespace

void openSettingsDialog(std::function<void(const PluginSettings &)> apply)
{
	if (openDialog) {
		openDialog->raise();
		openDialog->activateWindow();
		return;
	}
	auto *window = static_cast<QWidget *>(obs_frontend_get_main_window());
	auto *dialog = new QDialog(window);
	openDialog = dialog;
	dialog->setAttribute(Qt::WA_DeleteOnClose);
	dialog->setWindowTitle(uiText("Settings.Title"));
	dialog->setMinimumWidth(460);

	const PluginSettings settings = loadPluginSettings();
	auto *serverUrl = new QLineEdit(QString::fromStdString(settings.connection.serverUrl));
	serverUrl->setPlaceholderText(QStringLiteral("http://127.0.0.1:8787"));
	auto *stationId = new QLineEdit(QString::fromStdString(settings.connection.stationId));
	auto *token = new QLineEdit(QString::fromStdString(settings.connection.token));
	token->setEchoMode(QLineEdit::Password);
	auto *showDock = new QCheckBox(uiText("Settings.ShowDock"));
	showDock->setChecked(settings.showDock);
	auto *checkUpdates = new QCheckBox(uiText("Settings.CheckUpdates"));
	checkUpdates->setChecked(settings.checkUpdates);
	auto *status = new QLabel();
	statusLabel = status;
	status->setWordWrap(true);
	status->setTextInteractionFlags(Qt::TextSelectableByMouse);

	auto *help = new QLabel(uiText("Settings.Help"));
	help->setWordWrap(true);

	auto *form = new QFormLayout();
	form->addRow(uiText("Settings.ServerUrl"), serverUrl);
	form->addRow(uiText("Settings.StationId"), stationId);
	form->addRow(uiText("Settings.Token"), token);
	form->addRow(QString(), showDock);
	form->addRow(QString(), checkUpdates);
	form->addRow(uiText("Settings.Status"), status);

	auto *buttons = new QDialogButtonBox(QDialogButtonBox::Close);
	QPushButton *save = buttons->addButton(uiText("Settings.Apply"), QDialogButtonBox::ApplyRole);
	save->setDefault(true);
	QPushButton *openDock = buttons->addButton(uiText("Settings.OpenDock"), QDialogButtonBox::ActionRole);

	auto *layout = new QVBoxLayout(dialog);
	layout->addWidget(help);
	layout->addLayout(form);
	layout->addWidget(buttons);

	const auto read = [=]() {
		PluginSettings result = loadPluginSettings();
		result.connection = {serverUrl->text().toStdString(), stationId->text().toStdString(),
				     token->text().toStdString()};
		result.showDock = showDock->isChecked();
		result.checkUpdates = checkUpdates->isChecked();
		return result;
	};
	// The status comes from the connection (`showConnectionStatus`); a wrong address is shown at once.
	const auto checkUrl = [=]() {
		const bool valid = dockUrl(serverUrl->text().toStdString()).has_value();
		openDock->setEnabled(valid);
		status->setText(valid || serverUrl->text().trimmed().isEmpty()
					? statusText(Connection::instance().status())
					: uiText("Status.BadUrl"));
	};

	QObject::connect(buttons, &QDialogButtonBox::rejected, dialog, &QDialog::close);
	QObject::connect(save, &QPushButton::clicked, dialog, [=]() {
		if (!savePluginSettings(read()))
			QMessageBox::warning(dialog, uiText("Settings.Title"), uiText("Settings.SaveFailed"));
		apply(loadPluginSettings()); // as saved: trimmed
	});
	QObject::connect(openDock, &QPushButton::clicked, dialog, [=]() {
		if (const auto url = dockUrl(serverUrl->text().toStdString()))
			QDesktopServices::openUrl(QUrl(QString::fromStdString(*url)));
	});
	QObject::connect(serverUrl, &QLineEdit::textChanged, dialog, checkUrl);

	checkUrl();
	dialog->show();
}

void showConnectionStatus(const ConnectionStatus &status)
{
	if (statusLabel)
		statusLabel->setText(statusText(status));
}

} // namespace texte_distant
