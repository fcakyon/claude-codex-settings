# Screenshot annotations

Cirro accepts a JSON object. Omit fields you do not need.

```json
{
  "caption": "The Open filter now hides closed issues",
  "highlights": [{"x": 24, "y": 40, "width": 160, "height": 48}],
  "redactions": [{"x": 240, "y": 20, "width": 120, "height": 30}],
  "accent": "#4a8fff"
}
```

Use whole pixels measured from the top-left of the input PNG. Rectangles must fit inside its bounds. A highlight dims the area outside the selected rectangles. Redactions cover pixels with black. Captions add a footer beneath the image.
