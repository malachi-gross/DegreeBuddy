"""Course import: turn a file a student drops (spreadsheet, degree-audit or transcript PDF, Word, CSV, text) into candidate course rows.

Nothing here touches the database or the network, and nothing is stored: `extract` reads bytes into text or tables, `parse` finds
courses in them. The API route matches the rows against the catalog."""
from degreebuddy.importer.extract import Extracted, ImportProblem, Sheet, extract
from degreebuddy.importer.parse import Row, parse

__all__ = ["Extracted", "ImportProblem", "Row", "Sheet", "extract", "parse"]
