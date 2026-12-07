cmake_minimum_required(VERSION 3.28...3.30)

include("${CMAKE_CURRENT_SOURCE_DIR}/cmake/common/bootstrap.cmake" NO_POLICY_SCOPE)

project(${_name} VERSION ${_version})

option(ENABLE_FRONTEND_API "Use obs-frontend-api for UI functionality" ON)
option(ENABLE_QT "Use Qt functionality" ON)

include(compilerconfig)
include(defaults)
include(helpers)

if(NOT ENABLE_FRONTEND_API OR NOT ENABLE_QT)
  message(FATAL_ERROR "Texte distant needs ENABLE_FRONTEND_API and ENABLE_QT")
endif()

list(APPEND CMAKE_MODULE_PATH "${CMAKE_CURRENT_SOURCE_DIR}/cmake/texte-distant")
include(json)
include(ixwebsocket)
add_subdirectory(src/core)

add_library(${CMAKE_PROJECT_NAME} MODULE)

find_package(libobs REQUIRED)
find_package(obs-frontend-api REQUIRED)
find_package(Qt6 REQUIRED COMPONENTS Widgets Core)
target_link_libraries(
  ${CMAKE_PROJECT_NAME}
  PRIVATE OBS::libobs OBS::obs-frontend-api Qt6::Core Qt6::Widgets ixwebsocket texte-distant-core
)
target_compile_options(
  ${CMAKE_PROJECT_NAME}
  PRIVATE $<$<C_COMPILER_ID:Clang,AppleClang>:-Wno-quoted-include-in-framework-header -Wno-comma>
)
# The OBS browser panel does not work on Wayland: the dock is then opened in a browser.
if(OS_LINUX)
  target_compile_definitions(${CMAKE_PROJECT_NAME} PRIVATE ENABLE_WAYLAND)
endif()
# No Q_OBJECT in the plugin: the obs-browser header must not go through moc.
set_target_properties(${CMAKE_PROJECT_NAME} PROPERTIES AUTOMOC OFF AUTOUIC OFF AUTORCC OFF)

target_sources(
  ${CMAKE_PROJECT_NAME}
  PRIVATE
    src/browser-dock.cpp
    src/browser-dock.hpp
    src/connection.cpp
    src/connection.hpp
    src/global-settings.cpp
    src/global-settings.hpp
    src/plugin-main.cpp
    src/remote-text-source.cpp
    src/remote-text-source.hpp
    src/settings-dialog.cpp
    src/settings-dialog.hpp
    src/ui.hpp
    src/update-check.cpp
    src/update-check.hpp
)

set_target_properties_plugin(${CMAKE_PROJECT_NAME} PROPERTIES OUTPUT_NAME ${_name})

if(OS_LINUX)
  # Debian packages keep the licence in /usr/share/doc/<package>/copyright.
  install(FILES LICENSE DESTINATION ${CMAKE_INSTALL_DATAROOTDIR}/doc/${CMAKE_PROJECT_NAME} RENAME copyright)
endif()
