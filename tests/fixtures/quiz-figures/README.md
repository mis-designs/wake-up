# Quiz figure regression fixtures

Original, unmodified catalog images retrieved on 2026-09-08 from the public asset bucket already referenced by the All Books project:

`https://pub-21131aa867534601af79c34beb746fb7.r2.dev/Figure/fig{number}.jpg`

- 40: reported yield-sign corner clipped by the former fixed mask.
- 698: monochrome double triangle.
- 704: high-resolution monochrome temperature symbol.
- 552: grey road diagram.

Tests remove only the label and compare all remaining decoded pixels against these originals.

The additional fig971.jpg fixture is the unmodified local R2 archive copy for
all_3_249. The paired signs have no printed letters. The presentation test checks
A beside the blue circle and B beside the red triangle, preserving both drawings.

The unmodified fig602.jpg R2 fixture for all_12_143 has no vehicle letters.
The owner's labelled reference shows H below the red car and S on the left
of the yellow car. Apply these marks only to this exact plate.
