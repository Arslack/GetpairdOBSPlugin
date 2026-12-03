# Logic of the plugin without OBS (settings, protocol, values): unit tested in tests/.
add_library(texte-distant-core STATIC)
target_sources(
  texte-distant-core
  PRIVATE field-store.cpp protocol.cpp settings.cpp version.cpp
  PUBLIC field-store.hpp protocol.hpp settings.hpp version.hpp
)
target_include_directories(texte-distant-core PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}")
target_link_libraries(texte-distant-core PUBLIC nlohmann_json::nlohmann_json)
set_target_properties(texte-distant-core PROPERTIES POSITION_INDEPENDENT_CODE ON)
