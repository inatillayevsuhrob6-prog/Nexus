from __future__ import annotations

import asyncio
from dataclasses import dataclass

import httpx
from bs4 import BeautifulSoup
from duckduckgo_search import DDGS

from app.config import Settings
from app.services.ai_provider import AIProvider


@dataclass
class ResearchSource:
    title: str
    url: str
    snippet: str


@dataclass
class ResearchReport:
    query: str
    summary: str
    post_ideas: list[str]
    sources: list[ResearchSource]


class InternetResearchService:
    """
    Finds fresh news, trends, and channel-relevant topics with strict source
    attribution and copyright-safe original synthesis (never copy-pastes articles).
    """

    def __init__(self, settings: Settings, ai: AIProvider) -> None:
        self.settings = settings
        self.ai = ai

    async def _search_tavily(self, query: str, max_results: int = 5) -> list[ResearchSource]:
        if not self.settings.tavily_api_key:
            return []
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                "https://api.tavily.com/search",
                json={
                    "api_key": self.settings.tavily_api_key,
                    "query": query,
                    "max_results": max_results,
                    "search_depth": "basic",
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return [
                ResearchSource(
                    title=item.get("title", "Manba"),
                    url=item.get("url", ""),
                    snippet=item.get("content", "")[:450],
                )
                for item in data.get("results", [])
                if item.get("url")
            ]

    async def _search_duckduckgo(self, query: str, max_results: int = 5) -> list[ResearchSource]:
        def _run() -> list[ResearchSource]:
            results: list[ResearchSource] = []
            with DDGS() as ddgs:
                for row in ddgs.text(query, max_results=max_results):
                    results.append(
                        ResearchSource(
                            title=row.get("title", "Manba"),
                            url=row.get("href", ""),
                            snippet=row.get("body", "")[:450],
                        )
                    )
            return results

        return await asyncio.to_thread(_run)

    async def fetch_excerpt(self, url: str) -> str:
        """Safely extracts short clean text context without copying full articles."""
        if not url.startswith(("http://", "https://")):
            return ""
        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
                resp = await client.get(url, headers={"User-Agent": "NexusAIManager/1.0"})
                resp.raise_for_status()
                soup = BeautifulSoup(resp.text, "html.parser")
                paragraphs = [p.get_text(" ", strip=True) for p in soup.find_all("p")]
                joined = " ".join(paragraphs)
                return joined[:900]
        except Exception:
            return ""

    async def research_topic(self, query: str, channel_topic: str = "Umumiy") -> ResearchReport:
        sources: list[ResearchSource] = []
        if self.settings.search_provider == "tavily" and self.settings.tavily_api_key:
            sources = await self._search_tavily(query)
        if not sources:
            sources = await self._search_duckduckgo(query)

        if not sources:
            return ResearchReport(
                query=query,
                summary="Kechirasiz, ushbu so'rov bo'yicha ochiq internet manbalari topilmadi.",
                post_ideas=[],
                sources=[],
            )

        sources_text = "\n\n".join(
            f"[{idx + 1}] {s.title}\nURL: {s.url}\nQisqacha: {s.snippet}"
            for idx, s in enumerate(sources)
        )
        system_prompt = (
            "Sen professional internet-tadqiqotchi va kontent-analitiksan. "
            "MUALLIFLIK HUQUQI QOIDASI: Hech qachon manbalardagi matnni so'zma-so'z ko'chirma! "
            "Faqat faktlarni tahlil qilib, o'z so'zing bilan original o'zbekcha tahlil va post g'oyalari yoz. "
            "Manbalarni [1], [2] ko'rinishida aniq ko'rsat.\n"
            "Faqat JSON qaytar: {\"summary\": \"...\", \"post_ideas\": [\"...\", \"...\", \"...\"]}"
        )
        prompt = (
            f"Kanal mavzusi: {channel_topic}\n"
            f"Qidiruv so'rovi: {query}\n\n"
            f"Topilgan manbalar:\n{sources_text}"
        )
        parsed = await self.ai.generate_json(prompt, system_prompt=system_prompt)
        return ResearchReport(
            query=query,
            summary=str(parsed.get("summary", "")),
            post_ideas=[str(x) for x in parsed.get("post_ideas", [])][:5],
            sources=sources,
        )
