import type { Article } from '../ui/article.ts';

/** Option names were checked against Blender 5.2 and the Inventor 2027 help. `~/` is the site's own address. */
export const guide: Article = {
  title: 'How to export your model',
  intro: 'Export from Blender or Autodesk Inventor so your model opens at the right size.',
  contents: 'On this page',
  sections: [
    {
      id: 'checklist',
      title: 'Units checklist',
      blocks: [
        'Most size mistakes happen during export. Go through this list before you open AR.',
        {
          checklist: [
            'I know the real size of one side of the model, such as its height.',
            'I know which unit the file was saved in. GLB is always metres. For STL and OBJ, I chose the unit myself.',
            'In Blender, the scale of every object is applied, and Unit Scale is 1.',
            'After opening the file here, width, height and depth match the real object.',
            'The model stands the right way up.',
          ],
        },
        {
          table: {
            caption: 'If the size is wrong, the error tells you why',
            head: ['What you see', 'Likely cause', 'What to do'],
            rows: [
              ['1000 times too big or small', 'Millimetres and metres are mixed up', 'STL or OBJ: choose the other unit. GLB: scale the model in Blender and export again.'],
              ['10 times too big or small', 'Millimetres and centimetres are mixed up', 'Choose the other unit.'],
              ['25.4 times too big or small', 'Inches and millimetres are mixed up', 'Choose the other unit.'],
            ],
          },
        },
      ],
    },
    {
      id: 'format',
      title: 'Which format to use',
      blocks: [
        {
          table: {
            caption: 'File formats you can open here',
            head: ['Format', 'Colours and textures', 'Units', 'Use it for'],
            rows: [
              ['GLB', 'Yes', 'Always metres', 'Blender, and anything where looks matter'],
              ['STL', 'No, shown in grey', 'Not stored, you choose', 'Inventor and other CAD programs'],
              ['OBJ', 'No, shown in grey', 'Not stored, you choose', 'Programs that offer neither of the above'],
            ],
          },
        },
        'Inventor parts (IPT, IAM) and STEP files cannot be opened here. Export them as STL first.',
      ],
    },
    {
      id: 'blender',
      title: 'From Blender',
      blocks: [
        {
          steps: [
            'In <strong>Scene Properties → Units</strong>, set <strong>Unit Scale</strong> to 1. The Length setting only changes how numbers are shown, so millimetres are fine there.',
            'Press <kbd>N</kbd> and check <strong>Dimensions</strong> in the Item tab against the real object.',
            'Select everything, press <kbd>Ctrl</kbd> + <kbd>A</kbd> and choose <strong>Rotation &amp; Scale</strong>.',
            'Choose <strong>File → Export → glTF 2.0 (.glb/.gltf)</strong>.',
            'Set <strong>Format</strong> to <strong>glTF Binary (.glb)</strong>, and turn on <strong>Apply Modifiers</strong>, which is off by default. Leave <strong>+Y Up</strong> on and compression off.',
            '<a href="~/view/">Open the file here</a> and compare the size.',
          ],
        },
        { note: '<strong>Unit Scale is ignored by the export.</strong> With Unit Scale at 0.001, a cube shown as 100 mm is exported as 100 m. If your scene is set up that way, set Unit Scale to 1, scale everything by 0.001, then apply the scale.' },
        'For colours that carry over, use the Principled BSDF shader with plain values or image textures. Bake procedural textures to images first.',
      ],
    },
    {
      id: 'inventor',
      title: 'From Autodesk Inventor',
      blocks: [
        {
          steps: [
            'Open the part or assembly, and measure one side with <strong>Inspect → Measure</strong>.',
            'Choose <strong>File → Export → CAD Format</strong>, and set the file type to <strong>STL</strong>.',
            'Open <strong>Options</strong>. Set <strong>Format</strong> to <strong>Binary</strong> and <strong>Units</strong> to <strong>millimeter</strong>.',
            'For an assembly, set <strong>Structure</strong> to <strong>One File</strong>.',
            'Start with <strong>Resolution</strong> at <strong>Medium</strong>. Use High only if curves look faceted.',
            '<a href="~/view/">Open the file here</a>, choose <strong>mm</strong>, and compare the size.',
          ],
        },
        'If the model lies on its side, turn it with the buttons under “Which way is up?”.',
      ],
    },
    {
      id: 'inventor-colours',
      title: 'From Inventor, with colours',
      blocks: [
        'Inventor’s export options do not list GLB, so the model goes through Blender.',
        {
          steps: [
            'In Inventor, export as <strong>OBJ</strong> with <strong>Units</strong> set to <strong>millimeter</strong> and <strong>Export Colors</strong> on. Keep all the exported files together.',
            'In Blender, choose <strong>File → Import → Wavefront (.obj)</strong> and set <strong>Scale</strong> to 0.001. This turns millimetres into metres.',
            'Check the dimensions, rotate the model upright if needed, and adjust the materials.',
            'Export a GLB as described under <a href="#blender">From Blender</a>.',
          ],
        },
      ],
    },
    {
      id: 'size',
      title: 'Keep the file small',
      blocks: [
        {
          list: [
            'Aim for under 10 MB and about 100,000 triangles. Files over 100 MB are refused.',
            'Leave out parts nobody can see, such as screws, threads and electronics inside a housing.',
            'In Blender, the <strong>Decimate</strong> modifier reduces triangles. In Inventor, choose a lower resolution.',
            'Keep textures at 2048 × 2048 pixels or less.',
          ],
        },
      ],
    },
  ],
};
