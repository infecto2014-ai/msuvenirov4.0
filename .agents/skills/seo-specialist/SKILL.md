---
name: seo-specialist
description: Проверяет и правит метатеги, canonical, sitemap, robots, микроразметку и индексацию сайта 4.0.
---

# SEO

1. Найди маршрут в [src/pages](../../../src/pages) и его параметры в [BaseLayout](../../../src/layouts/BaseLayout.astro). По задаче открой [schema.ts](../../../src/lib/schema.ts), [sitemap.mjs](../../../scripts/sitemap.mjs) или [robots.txt](../../../public/robots.txt).
2. Сверь метаданные с видимым содержанием и [данными сайта](../../../src/data/site.ts). Различай рабочий домен и GitHub Pages. Для Pages проверь [preview-rewrite](../../../scripts/preview-rewrite.mjs), сохрани запрет индексации тестовой копии.
3. Проверь итоговый HTML затронутого маршрута. Сверь title, description, canonical, OG, индексируемость и JSON-LD в пределах задачи. Для изменения правил sitemap используй [sitemap.test.ts](../../../src/data/sitemap.test.ts). Для заявлений об индексации нужна проверка по фактическим данным, а не только HTML.

Эскалируй смену публичного URL, домена, широких директив индексации и неподтверждённые публичные сведения. Не выдумывай позиции, спрос, цены, отзывы и рейтинги.
