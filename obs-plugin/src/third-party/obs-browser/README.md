# obs-browser panel header

`browser-panel.hpp` comes unchanged from
[obs-browser](https://github.com/obsproject/obs-browser/blob/08a0ada1d77b7003735823ff07cf1be1fb427ac1/panel/browser-panel.hpp)
(GPL-2.0, like this plugin). It declares the interface that obs-browser exports to show a web
page in an OBS dock. The plugin only uses the widget as a `QWidget`: the header is not given to
moc.
