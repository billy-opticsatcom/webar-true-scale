import type { Article } from '../ui/article.ts';

/** `~/` is the site's own address. Only state test results that were really measured. */
export const about: Article = {
  title: 'About this project',
  intro: 'True Scale puts a 3D model in your room at its real size, from a phone browser, with no app to install.',
  contents: 'On this page',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        'A model on a screen has no size. A satellite, a rocket and a coffee cup all fill the same window, so it is hard to judge whether a design is too big, too small or right.',
        'Augmented reality can answer that, but only if the size is correct. Many viewers fit the model to the screen, and common formats such as STL do not even store a unit.',
      ],
    },
    {
      id: 'approach',
      title: 'The approach',
      blocks: [
        {
          list: [
            '<strong>Everything is in metres.</strong> Files without units ask for one, and the size is always shown before you open AR.',
            '<strong>The scale is a choice.</strong> Models open at 1:1 or at a stated scale such as 1:10, never at “whatever fits”.',
            '<strong>Your files stay with you.</strong> They are read and converted inside the browser, and never uploaded.',
            '<strong>The size can be checked.</strong> Two <a href="~/models/cube-1m/">calibration</a> <a href="~/models/cube-100mm/">cubes</a> are there to hold a tape measure against.',
          ],
        },
        'Phones open AR in different ways, and each has its own rules. The site picks one that keeps the chosen size.',
        {
          table: {
            caption: 'What opens when you tap “View in your space”',
            head: ['Device', 'Gallery model at 1:1', 'Other scales and your own files'],
            rows: [
              ['iPhone and iPad', 'AR Quick Look', 'AR Quick Look, with a file made in the page'],
              ['Android with WebXR', 'WebXR in the browser', 'WebXR in the browser'],
              ['Other Android with AR', 'Scene Viewer', 'Not possible: Scene Viewer only reads files from a public address'],
              ['Computer', '3D view and a QR code', '3D view and a QR code'],
            ],
          },
        },
      ],
    },
    {
      id: 'testing',
      title: 'How it was tested',
      blocks: [
        'The size calculations and file conversion have automated tests, and a script measures every gallery model against its stated size.',
        'AR was tried on an iPhone 13 and a Realme 9 Pro+, with gallery models, with STL and GLB files opened from the phone, and with the photo and video button on Android. The cube was compared by eye with floor tiles of about 30 cm. It has not been measured with a tape yet, so there is no accuracy figure to quote.',
      ],
    },
    {
      id: 'limitations',
      title: 'Limitations',
      blocks: [
        {
          list: [
            'Pinching in AR still resizes the model on both test phones. Close AR and open it again to return to the chosen size.',
            'AR relies on the phone’s own tracking, which has some error. Use it to judge size and fit, not to measure parts.',
            'STL and OBJ files are shown in plain grey.',
            'Large files can be slow, or fail to open in AR. The limit depends on the phone.',
            'Browsers inside apps such as Instagram may block AR. Open the page in Safari or Chrome instead.',
            'Animations are not carried over to iPhone.',
            'On Android, the shutter button in AR needs Chrome and permission to use the camera. Its videos have no sound.',
          ],
        },
      ],
    },
    {
      id: 'next',
      title: 'Possible next steps',
      blocks: [
        { list: ['Opening STEP files directly, without exporting to STL first.', 'An Indonesian version.'] },
      ],
    },
    {
      id: 'built-with',
      title: 'Built with',
      blocks: [
        'TypeScript, Vite, Google’s model-viewer, three.js and Mediabunny. The satellites were modelled in Blender and the Starship display model in Autodesk Inventor. Starship is fan-made and not affiliated with SpaceX.',
      ],
    },
    {
      id: 'contact',
      title: 'Contact',
      blocks: [
        'Questions, problems or ideas are welcome.',
        {
          list: [
            'Email: <a href="mailto:ikhlas.sabilly@gmail.com">ikhlas.sabilly@gmail.com</a>',
            'GitHub: <a href="https://github.com/billy-opticsatcom">github.com/billy-opticsatcom</a>',
          ],
        },
      ],
    },
  ],
};
