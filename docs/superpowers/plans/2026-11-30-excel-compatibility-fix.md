# Excel repair warning

The downloaded sprint XLSX prompted Microsoft Excel to repair its contents. Inspection of the actual download confirmed `sheetPr` contained `pageSetUpPr` before `outlinePr`, violating the Open XML CT_SheetPr sequence. ExcelJS 4's writer emits this order when fit-to-page printing and outline properties are combined. The previous ExcelJS round-trip tests accepted the invalid sequence.

Disable optional fit-to-page printing while retaining landscape orientation, the table, frozen headers, dates, numeric hours and parent-above-child grouping. A second regression test exposed ExcelJS placing notes' `legacyDrawing` after `tableParts`, violating CT_Worksheet. Omit optional parent-estimate notes; the blank parent estimate and subtask rows continue to avoid double counting.

Validation: both issues received raw saved-XML regression tests and expected failing runs before their fixes. Workbook tests cover populated, empty and nested sprints. All 1,793 tests in 173 files, typecheck, ESLint and production build passed. Independent review found no actionable issues. Native Excel automation timed out, so direct desktop opening is not claimed. Original user downloads were left unchanged. Release follows the previously authorized dev/main workflow.

Schema reference: https://github.com/dotnet/Open-XML-SDK/blob/main/data/schemas/schemas_openxmlformats_org_spreadsheetml_2006_main.json
