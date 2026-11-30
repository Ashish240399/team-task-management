# Excel repair warning

The downloaded sprint XLSX prompted Microsoft Excel to repair its contents. Inspection of the actual download confirmed `sheetPr` contained `pageSetUpPr` before `outlinePr`, violating the Open XML CT_SheetPr sequence. ExcelJS 4's writer emits this order when fit-to-page printing and outline properties are combined. The previous ExcelJS round-trip tests accepted the invalid sequence.

Disable optional fit-to-page printing while retaining landscape orientation, the table, frozen headers, dates, numeric hours and parent-above-child grouping. A second regression test exposed ExcelJS placing notes' `legacyDrawing` after `tableParts`, violating CT_Worksheet. Omit optional parent-estimate notes; the blank parent estimate and subtask rows continue to avoid double counting.

Validation: both issues received raw saved-XML regression tests and expected failing runs before their fixes. Workbook tests cover populated, empty and nested sprints. The initial compatibility fix passed all 1,793 tests in 173 files, typecheck, ESLint and production build. Independent review found no actionable issues. Native Excel automation timed out, so direct desktop opening is not claimed. Original user downloads were left unchanged. Release follows the previously authorized dev/main workflow.

Schema reference: https://github.com/dotnet/Open-XML-SDK/blob/main/data/schemas/schemas_openxmlformats_org_spreadsheetml_2006_main.json

## User follow-up: combine repeated metadata

Before merge, the user requested combined project and sprint cells instead of repetition. A:F now merge vertically across the task rows, keeping all 11 column headings. The native Excel table occupies G:K so it never intersects merged cells; task filters, dates, numeric hours and subtask outlines remain available. A new saved-workbook test first failed for absent merges and then passed, asserting merged masters, date values, separate task cells and the table range. Final validation passed: 1,794 tests across 173 files, typecheck, ESLint, production build and whitespace checks. Independent follow-up review found no actionable issues. Publishing is pending at this commit.
