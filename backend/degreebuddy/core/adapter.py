"""Contract every school implements. Shared pipeline code only talks to this."""
from __future__ import annotations
from abc import ABC, abstractmethod
from .model import Course, ProgramRaw, SectionRow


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

    def framework_programs(self, pages: dict[str, str], courses: dict[str, Course]) -> list[ProgramRaw]:
        """Optional: documents that are not ordinary programs but define requirements for everyone
        (general-education frameworks, university-wide degree rules). `pages` = html of this school's
        `extra_page_urls()` keyed by url; `courses` = every parsed course (so attribute evidence can be
        attached). Return ProgramRaw objects with program_type set (e.g. "gen_ed")."""
        return []


class CourseSource(ABC):
    """Where a school's schedule of classes comes from (class search site, bulk file). Sits beside SchoolAdapter, which reads the catalog.
    A source only fetches and normalizes; storing, labelling and planning live in `offerings/` and never see a school's page layout."""
    school_id: str

    @abstractmethod
    def terms(self) -> list[str]:
        """Term codes the source can return, like ["2025-fall", "2026-spring"], oldest first."""

    @abstractmethod
    def fetch_sections(self, term: str) -> list[SectionRow]:
        """EVERY section of the term. Check the term on each returned row: a source that quietly answers with another term must raise,
        not return it. A partial list must raise too, because a stored term is treated as complete evidence that a missing course did not run."""
