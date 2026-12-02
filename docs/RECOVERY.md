# Карта сопровождения 4.0

Правила — [AGENTS.md](../AGENTS.md), команды — [deploy/README.md](../deploy/README.md). Сайт опубликован, идёт сопровождение. История разработки для обычных задач не требуется.

## Рабочее состояние
- Проверка 02.12.2026 в 13:01 UTC. На VPS ссылка `current` ведёт в `20261201T233109Z-c3f9d956fbf7`. Из `/srv/msuvenirov4/current/REVISION` прочитан SHA `c3f9d956fbf71b11c256844a8ead9e4c248ee146`. До правки документации GitHub `main` и обновлённая локальная копия указывали на тот же SHA.
- VPS `129.101.118.200`: Timeweb Cloud, Новосибирск, Ubuntu 26.04, один CPU/~889 MiB RAM, swap 1 GiB. Node 24 LTS в `/opt`, команды в `/usr/local/bin`; Nginx, systemd, msmtp. Сборка отдельным пользователем с heap 640 MiB.
- HTTPS и автопродление настроены. Владелец подтвердил доставку тестовой заявки с вложением через SMTP Яндекса; повторная отправка без изменения кода/нового разрешения не требуется. После смены тарифа Timeweb может снова заблокировать SMTP 465.
- Публичный [health](https://msuvenirov.ru/api/orders/health) вернул HTTP 200, `ready: true`, `legalVersion: 2026-12-02.1`, `retentionDays: 90`. Редакция совпала с файлом действующего релиза. Все пять HTML-текстов в `/var/lib/msuvenirov4/legal-archive/2026-12-02.1` побайтно совпали с фрагментами документов из `current/dist` после штатной нормализации. Прежние архивы сохраняются.
- Служба `msuvenirov-orders` активна. Под её пользователем проверены доступ на исполнение почтовой обёртки и TLS-соединение msmtp 1.8.32 с Яндексом на порту 465. [Команды проверки](ORDER-INTAKE.md#почтовая-доставка).
- В Timeweb подтверждены ежедневные автоматические копии основного диска, хранится одна; последняя видимая копия — 01.12.2026 23:08 по отображению панели. Восстановление не выполнялось. Снимок может содержать удалённую тестовую заявку: при восстановлении исключить её и любые просроченные/удалённые данные до запуска сервиса.
- `previous` ведёт в полный релиз `20261201T161928Z-4730a47dee6e`. Из его `REVISION` прочитан SHA `4730a47dee6e624b1a298966eae37451777420d2`, редакция релиза `2026-12-01.1`. На диске только эти два релиза. Штатный откат к предыдущему заблокирован из-за различия редакций.

## Где вносить изменения
| Задача | Основные файлы |
| --- | --- |
| Цены и контакты | `src/data/pricing.ts`, `src/data/site.ts`; расчёты используют общий прайс |
| Одежда и услуги | `src/layouts/CatalogPage.astro`, `src/data/catalog-editorial.ts`, `src/components/garment`, `src/components/services`, `src/data/garments` |
| Футболки и худи | `src/pages/pechat-na-futbolkah.astro`, `pechat-na-hudi.astro`; `src/components/tshirt`, `src/components/hoodie`; `src/lib/tshirt-order.ts` |
| Кружки, значки, стикеры, календари | `src/layouts/ObjectPage.astro`, `src/data/object-stories.ts`, `src/components/objects` |
| Полиграфия, визитки, блокноты | `src/layouts/PaperPage.astro`, `src/components/print`, `src/data/pricing.ts` |
| Главная, меню, подвал | `src/pages/index.astro`, `src/components/home-concept`, `src/components/Logo.astro`, `src/data/site.ts` |
| Фото и портфолио | `src/data/portfolio.ts`, `portfolio-images.json`, `public/portfolio/scroll`, `src/pages/portfolio.astro`, `src/scripts/portfolio-gallery.ts` |
| Отзывы и компании | `src/data/reviews.ts`, `src/components/reviews`, `src/data/corporate-landing.ts`, `src/pages/korporativnym-klientam.astro` |
| Смета, редактор, форма | `src/lib/estimate-design.ts`, `editor-price.ts`, `editor-links.ts`, `src/components/islands/OrderDialog.tsx`, `server/orders.mjs`, `order-mail.mjs` |
| SEO и правовые тексты | `src/layouts/BaseLayout.astro`, `scripts/sitemap.mjs`, `src/data/legal*`, `scripts/privacy-release.mjs` |

## Важные ограничения
- Новые категории используют действующие шаблоны; URL не менять без задачи. Исходники фото/иллюстраций — `src/assets`, оптимизированные ресурсы — `public`; `docs/image-prompts` читать только при работе с иллюстрациями.
- Главная: витрина → работы → конструктор → отзывы. Обложка `public/og-home-heron-v1.jpg`; Pages переписывает OG/Twitter URL через `scripts/preview-rewrite.mjs`. Анимации `src/scripts` сохраняют конечный кадр без JS/reduced-motion; прокрутка нативная.
- Футболки: белые/чёрные от 1 шт., цветные от 5; своя вещь оплачивается за нанесение. Грудь/спина А6–А3, плечи только А6; два плеча занимают два из пяти мест. Свыше 50 футболок, 300 кружек или 1000 значков — индивидуальный расчёт. Пороги сверять с текущим кодом/тестами, не вводить вторую таблицу цен.
- В полиграфии цена за штуку округляется до рубля, затем умножается на тираж; минимум и дискретные тиражи находятся в прайсе. Калькулятор, таблицы и смета используют один расчёт.
- Редактор `/konstruktor` работает из `public/editor-module`; синхронизация только по задаче: `node scripts/sync-editor.mjs "<checkout konstruktor>"`. Макет и PNG — в IndexedDB; `?item=` редактирует строку сметы. Расчёт — `editor-price.ts`, связь макетов/файлов — `estimate-design.ts`.
- API `POST /api/orders`: 10 файлов, до 20 МиБ каждый/50 МиБ суммарно; вложения суммарно до 15 МиБ идут в письмо, большие наборы остаются в закрытом каталоге. Вложения перед открытием проверяет сотрудник. Очистка при старте и каждую минуту; при остановке сервиса она не работает. Подробности — [ORDER-INTAKE.md](ORDER-INTAKE.md).
- Метрика запускается после согласия, внутри отдельного фрейма; форму и смету в аналитику не передавать. Новые правовые тексты требуют согласованной редакции и архива.

## Читать только по отдельной задаче
- [Предупреждения npm audit](dependency-audit.md) — применимость к VPS, браузеру, сборке и тестам на 02.12.2026; условия пересмотра версий.
- `docs/catalog-qa.md`, `scripts/check-*.mjs`, `catalog-*-check.cjs` — повторяемые проверки затронутого UI, не обязательный прогон при смене текста/документации.
- `docs/privacy-compliance.md`, `docs/consent-to-distribute.md` — правовые/организационные вопросы. Это датированные документы; инфраструктуру сверять с текущими сведениями и сервером.
- `docs/audit-2026-11-30` — исторические доказательства аудита старой ревизии, не текущий вердикт готовности. Часть замечаний исправлена. Открывать при возврате к конкретной находке; обновления зависимостей и отдельные меры безопасности требуют самостоятельной задачи.
