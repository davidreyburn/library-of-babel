/* Printed at the end of `npm test`, because the Node suite is not all of the
   gates and a green run should not imply that it is.
 *
 * Two of them need a browser. For a release they were pages you open rather
 * than commands you run, and a thing nobody is reminded of is a thing nobody
 * runs -- so now they are a command too. tools/browser-gates.mjs drives the
 * Chrome already on the machine and reads the pages' own verdicts back; it
 * still has no dependencies, and it exits 3 rather than 1 when there is no
 * browser to drive, because that is not the Library failing. */
console.log(`
  Two gates need a browser and are not run by \`npm test\`:

    core/conformance.html   the GPU agrees with the CPU about the lattice
    core/pagecheck.html     the pages actually work -- they boot, the panel
                            fills, the keys do something, something is on
                            the canvas, the room sentence names the room you
                            are standing in, nothing threw, and no draw call
                            was rejected

  npm run test:browser      runs both, headless, in the Chrome on this machine
  npm run test:all          this suite and then those

  Or npm start and open them. On Windows the first run links the shader
  through D3D, which takes about a minute and a half on a machine that has
  not seen it; through Metal it is a few milliseconds.

  And before a release, open pagecheck a second time under a second GPU
  backend -- Chrome takes --use-angle=<metal|gl|swiftshader>, each with its
  own --user-data-dir. This is not belt-and-braces. Bug log 21a put the bug
  back and measured it: on a permissive driver the error queue is empty, the
  canvas is not blank, and all 38 assertions pass on a page that is broken
  everywhere else. One machine cannot see this class.
`);
