# VisionHR public website design system

## Production source of truth
- Production branch: `modern-redesign`
- Shared homepage and standalone service-page styles: `/assets/modern.css`
- Shared legacy/secondary content-page styles: `/assets/modern-secondary.css`
- Shared secondary-page shell, navigation, footer and page-title treatment: `/assets/modern-secondary.js`

## Design rules
1. Do not add page-specific fonts, brand colours, button systems, navigation, footer styles, or competing global resets.
2. Keep the brand palette in the CSS custom properties at the top of `modern.css` and `modern-secondary.css`. Both files must use the same values:
   - Ink: `#241d31`
   - Muted ink: `#554d61`
   - Purple: `#5a4387`
   - Deep purple: `#342653`
   - Lavender surface: `#f7f4fa`
   - Border: `#e7e1ed`
3. Use DM Sans for interface and body text; DM Serif Display is reserved for selected editorial emphasis on the homepage.
4. Use the shared content width (1180px), restrained lavender/white surfaces, thin lavender borders, subtle shadows, and square-to-soft 4px corners.
5. Use the existing shared header and footer. Do not create a new header/footer on a secondary content page.
6. Keep content semantic and editable: use headings in order, paragraphs, lists, meaningful image alt text, and existing content. Do not replace original page copy with placeholder copy.
7. New WordPress-exported/static secondary pages must include both `/assets/modern-secondary.css` and deferred `/assets/modern-secondary.js`. The script adds the common shell and the `modern-secondary-page` body class; the stylesheet supplies the common layout and component styles.
8. New standalone pages built from the modern homepage/service-page template must include `/assets/modern.css` and use the same header, footer, navigation, and design tokens.
9. Portal application styles are separate: do not apply the public-page shell to Admin, CRM, or Client Portal application screens.

## Shared secondary-page components
- Hero: `.modern-secondary-hero`
- Breadcrumb: `.modern-secondary-breadcrumb`
- Main content: `.modern-secondary-content`
- Footer: `.modern-secondary-footer`
- Buttons: Elementor/WordPress button classes are normalized by the shared stylesheet.
- Cards: Elementor icon/image boxes, service/team/blog/price cards, and post cards inherit the shared border, surface, and shadow treatment.

## Change process
When changing the visual system, update the shared CSS/JS first, not individual pages. Check the homepage, an information page, a service page, a news listing, a news article, contact form, and mobile layout before deployment.
