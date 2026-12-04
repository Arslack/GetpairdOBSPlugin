# IXWebSocket (BSD-3-Clause): WebSocket and HTTP client, built into the plugin
# (docs/ARCHITECTURE.md explains the choice). TLS for wss:// and the update check: mbedTLS on
# Windows (from obs-deps, reads the Windows certificate store), OpenSSL on Linux (system
# certificates).
include_guard(GLOBAL)
include(FetchContent)

set(USE_TLS ON CACHE BOOL "" FORCE)
if(WIN32)
  set(USE_MBED_TLS ON CACHE BOOL "" FORCE)
  set(USE_OPEN_SSL OFF CACHE BOOL "" FORCE)
else()
  set(USE_MBED_TLS OFF CACHE BOOL "" FORCE)
  set(USE_OPEN_SSL ON CACHE BOOL "" FORCE)
endif()
set(USE_ZLIB OFF CACHE BOOL "" FORCE)
set(IXWEBSOCKET_INSTALL OFF CACHE BOOL "" FORCE)
set(BUILD_SHARED_LIBS OFF)

FetchContent_Declare(
  ixwebsocket
  GIT_REPOSITORY https://github.com/machinezone/IXWebSocket.git
  GIT_TAG v11.4.6
  GIT_SHALLOW TRUE
)
FetchContent_MakeAvailable(ixwebsocket)
if(WIN32)
  # mbedTLS of obs-deps draws its random numbers from Windows CNG.
  target_link_libraries(ixwebsocket PRIVATE bcrypt)
endif()
# Third-party code: its warnings do not fail the build of the plugin.
set_target_properties(ixwebsocket PROPERTIES POSITION_INDEPENDENT_CODE ON COMPILE_WARNING_AS_ERROR OFF)
