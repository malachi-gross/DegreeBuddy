"""Contract every school implements. Shared pipeline code only talks to this."""
from __future__ import annotations
from abc import ABC, abstractmethod
from .model import Course, ProgramRaw


class SchoolAdapter(ABC):
    school_id: str
    catalog_year: str

    @abstractmethod
    def course_page_urls(self) -> list[str]: ...

    @abstractmethod
    def program_page_urls(self) -> list[str]: ...

    @abstractmethod
    def extra_page_urls(self) -> list[str]:
        """School-specific pages worth snapshotting (gen-ed framework, policies...)."""

    @abstractmethod
    def parse_courses(self, url: str, html: str) -> list[Course]: ...

    @abstractmethod
    def parse_program(self, url: str, html: str) -> ProgramRaw | None: ...
