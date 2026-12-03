# Unit tests of the plugin core, built without OBS:
#   cmake -S obs-plugin/tests -B build_tests && cmake --build build_tests && ctest --test-dir build_tests
cmake_minimum_required(VERSION 3.20)
project(texte-distant-core-tests LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED TRUE)

include("${CMAKE_CURRENT_SOURCE_DIR}/../cmake/texte-distant/json.cmake")
add_subdirectory("${CMAKE_CURRENT_SOURCE_DIR}/../src/core" core)

add_executable(core-tests core-tests.cpp)
target_link_libraries(core-tests PRIVATE texte-distant-core)
if(MSVC)
  target_compile_options(core-tests PRIVATE /W4 /WX)
  target_compile_options(texte-distant-core PRIVATE /W4 /WX)
else()
  target_compile_options(core-tests PRIVATE -Wall -Wextra -Werror)
  target_compile_options(texte-distant-core PRIVATE -Wall -Wextra -Wpedantic -Werror)
endif()

enable_testing()
add_test(NAME core COMMAND core-tests)
