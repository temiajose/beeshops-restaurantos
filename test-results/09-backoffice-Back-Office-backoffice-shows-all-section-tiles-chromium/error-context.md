# Page snapshot

```yaml
- generic [ref=e5]:
  - generic [ref=e6]: "[plugin:vite:esbuild] Transform failed with 1 error: /Users/macbook/beeshops-restaurantos/src/App.tsx:315:11: ERROR: The character \">\" is not valid inside a JSX element"
  - generic [ref=e7]: /Users/macbook/beeshops-restaurantos/src/App.tsx:315:0
  - generic [ref=e8]: "The character \">\" is not valid inside a JSX element 313 | } /> 314 | 315 | /> | ^ 316 | <Route 317 | path=\"/supervisor\""
  - generic [ref=e9]: at failureErrorWithLog (/Users/macbook/beeshops-restaurantos/node_modules/esbuild/lib/main.js:1467:15) at /Users/macbook/beeshops-restaurantos/node_modules/esbuild/lib/main.js:736:50 at responseCallbacks.<computed> (/Users/macbook/beeshops-restaurantos/node_modules/esbuild/lib/main.js:603:9) at handleIncomingPacket (/Users/macbook/beeshops-restaurantos/node_modules/esbuild/lib/main.js:658:12) at Socket.readFromStdout (/Users/macbook/beeshops-restaurantos/node_modules/esbuild/lib/main.js:581:7) at Socket.emit (node:events:514:20) at addChunk (node:internal/streams/readable:605:12) at readableAddChunkPushByteMode (node:internal/streams/readable:556:3) at Readable.push (node:internal/streams/readable:436:5) at Pipe.onStreamRead (node:internal/stream_base_commons:194:23)
  - generic [ref=e10]:
    - text: Click outside, press Esc key, or fix the code to dismiss.
    - text: You can also disable this overlay by setting
    - code [ref=e11]: server.hmr.overlay
    - text: to
    - code [ref=e12]: "false"
    - text: in
    - code [ref=e13]: vite.config.js
    - text: .
```