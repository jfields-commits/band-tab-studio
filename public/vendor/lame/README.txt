MP3 encoder used by "Render HQ audio"
=====================================

The file mp3.wasm (shipped by the build as its own, unmodified file) is the LAME MP3 encoder compiled to
WebAssembly by the npm package "wasm-media-encoders" 0.7.0 (https://github.com/arseneyr/wasm-media-encoders).

  - wasm-media-encoders JavaScript wrapper: MIT licence, (c) 2020-2024 arseneyr. Bundled into the app.
  - LAME 3.100 (https://lame.sourceforge.io): GNU Lesser General Public License, version 2 or later
    (https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html).

In line with the LGPL, the LAME code is not merged into the app's JavaScript: the compiled encoder is a separate
.wasm file that the app loads at run time and that can be replaced by any other build of LAME with the same interface.
Source code of LAME: https://sourceforge.net/projects/lame/files/lame/3.100/
Source of the WebAssembly build: https://github.com/arseneyr/wasm-media-encoders
The unmodified binary is node_modules/wasm-media-encoders/wasm/mp3.wasm (sha256 85e81719250b9a667b1258143f689dda70e3e57a7e7c29ab0b4cef65c8f6eb9a).

HQ renders are MP3, constant bit rate 192 kbps, 48 kHz stereo.
