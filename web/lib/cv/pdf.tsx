"use client";

/**
 * The resume as a real PDF file, downloaded straight away instead of going
 * through the print dialog. The text stays text, so an ATS can read it, and
 * every template setting the page uses (header, side column, timeline,
 * heading style, accent, type) is drawn the same way here.
 *
 * Built in the browser by @react-pdf/renderer, loaded only on click. The fonts
 * are the OFL Noto and Space Mono faces made by scripts/make-pdf-fonts.py.
 * Scripts those fonts do not cover (Arabic, Chinese, Japanese, Korean) fall
 * back to the print dialog: see `canDownloadPdf`.
 */

import type { DocumentProps } from "@react-pdf/renderer";
import type { ReactElement } from "react";

import { localDate, resumeLanguage, type CvTemplate, type SectionKey } from "@/lib/cv/templates";
import type { Contact, DraftResume } from "@/lib/cv/types";

/** Languages whose script the bundled PDF fonts cover. */
const PDF_SCRIPTS = new Set(["tr", "en", "de", "fr", "es", "it", "pt", "nl", "pl", "sv", "ru"]);

export function canDownloadPdf(language: string): boolean {
  return PDF_SCRIPTS.has(language);
}

/** The accent mixed into white: react-pdf has no alpha in colours. */
function tint(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(255 - (255 - c) * amount);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

function safeName(text: string | null | undefined): string {
  const base = (text ?? "").normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-");
  return base || "cv";
}

/** Builds the PDF and saves it as a file. */
export async function downloadResumePdf(input: {
  draft: DraftResume;
  contact: Contact;
  template: CvTemplate;
  language: string;
}): Promise<void> {
  const renderer = await import("@react-pdf/renderer");
  registerFonts(renderer.Font);
  const doc = buildDocument(renderer, input);
  const blob = await renderer.pdf(doc).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeName(input.contact.full_name)}-CV.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

let registered = false;
function registerFonts(Font: typeof import("@react-pdf/renderer").Font) {
  if (registered) return;
  registered = true;
  for (const family of ["NotoSans", "NotoSerif", "SpaceMono"]) {
    Font.register({
      family,
      fonts: [
        { src: `/fonts/pdf/${family}-400.ttf`, fontWeight: 400 },
        { src: `/fonts/pdf/${family}-700.ttf`, fontWeight: 700 },
      ],
    });
  }
  // Keep words whole: the default hyphenation splits names and technologies.
  Font.registerHyphenationCallback((word) => [word]);
}

type Renderer = typeof import("@react-pdf/renderer");

function buildDocument(
  { Document, Page, View, Text, Image }: Renderer,
  { draft, contact, template, language }: { draft: DraftResume; contact: Contact; template: CvTemplate; language: string },
): ReactElement<DocumentProps> {
  const lang = resumeLanguage(language);
  const head = (key: SectionKey) => lang.headings[key];
  const range = (a: string | null, b: string | null) => [localDate(a, lang.code), localDate(b, lang.code)].filter(Boolean).join(" – ");

  const family =
    template.font === "serif" ? "NotoSerif" : template.font === "mono" && lang.code !== "ru" ? "SpaceMono" : "NotoSans";
  const base = template.dense ? 9 : 9.8;
  const accent = template.accent;
  const sidebar = template.body === "sidebarLeft" || template.body === "sidebarRight";
  const filled = sidebar && template.side === "filled";
  const timeline = template.body === "timeline";
  const center = template.align === "center";
  const gap = template.dense ? 4 : 6;
  const padX = template.dense ? 30 : 38;
  const ink = "#16161d";
  const contactItems = [contact.email, contact.phone, contact.location].filter(Boolean) as string[];

  /* ---- headings -------------------------------------------------------- */
  const Heading = ({ k, onDark = false }: { k: SectionKey; onDark?: boolean }) => {
    const text = head(k).toLocaleUpperCase(lang.code);
    const common = { fontSize: base * 0.82, fontWeight: 700, letterSpacing: 1.3, marginTop: 12, marginBottom: 4 } as const;
    if (onDark) return <Text style={{ ...common, color: "#ffffff", borderBottomWidth: 0.8, borderBottomColor: "#ffffff", paddingBottom: 2 }}>{text}</Text>;
    switch (template.heading) {
      case "band":
        return <Text style={{ ...common, color: "#ffffff", backgroundColor: accent, paddingHorizontal: 5, paddingVertical: 2 }}>{text}</Text>;
      case "caps":
        return <Text style={{ ...common, color: accent, letterSpacing: 3, textAlign: center ? "center" : "left" }}>{text}</Text>;
      case "side":
        return <Text style={{ ...common, color: accent, borderLeftWidth: 3, borderLeftColor: accent, paddingLeft: 5 }}>{text}</Text>;
      case "underline":
        return (
          <View style={{ flexDirection: "row", marginTop: 12, marginBottom: 4 }}>
            <Text style={{ ...common, marginTop: 0, marginBottom: 0, color: accent, borderBottomWidth: 2, borderBottomColor: accent, paddingBottom: 1 }}>{text}</Text>
          </View>
        );
      case "box":
        return (
          <View style={{ flexDirection: "row", marginTop: 12, marginBottom: 4 }}>
            <Text style={{ ...common, marginTop: 0, marginBottom: 0, color: accent, borderWidth: 1.4, borderColor: accent, paddingHorizontal: 4 }}>{text}</Text>
          </View>
        );
      case "dots":
        return <Text style={{ ...common, color: accent, textAlign: "center", borderBottomWidth: 0.8, borderBottomColor: accent, borderBottomStyle: "dotted", paddingBottom: 2 }}>{text}</Text>;
      case "plain":
        return <Text style={{ ...common, color: accent, letterSpacing: 0, fontSize: base * 1.02 }}>{head(k)}</Text>;
      default:
        return <Text style={{ ...common, color: accent, borderBottomWidth: 1.4, borderBottomColor: accent, paddingBottom: 2 }}>{text}</Text>;
    }
  };

  const Bullets = ({ items }: { items: { text: string }[] }) => (
    <View style={{ marginTop: 2 }}>
      {items.map((b, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: 1.5 }}>
          <Text style={{ width: 10 }}>•</Text>
          <Text style={{ flex: 1 }}>{b.text}</Text>
        </View>
      ))}
    </View>
  );

  /* ---- header ---------------------------------------------------------- */
  const onBanner = template.header === "banner";
  const photo = contact.photo ? (
    // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt
    <Image
      src={contact.photo}
      style={{
        width: 70,
        height: 70,
        objectFit: "cover",
        borderWidth: 2,
        borderColor: onBanner ? "#ffffff" : accent,
        borderRadius: template.font === "serif" ? 35 : 3,
      }}
    />
  ) : null;
  const name = (
    <Text style={{ fontSize: base * 2.1, fontWeight: 700, color: onBanner ? "#ffffff" : accent, textAlign: center ? "center" : "left" }}>
      {contact.full_name ?? ""}
    </Text>
  );
  const headline = draft.headline ? (
    <Text style={{ fontSize: base * 1.1, fontWeight: 700, marginTop: 2, textAlign: center ? "center" : "left" }}>{draft.headline.text}</Text>
  ) : null;
  const contactLine =
    sidebar || !contactItems.length ? null : (
      <Text style={{ marginTop: 3, opacity: 0.8, textAlign: center ? "center" : "left" }}>{contactItems.join("  ·  ")}</Text>
    );

  let header: ReactElement;
  if (template.header === "banner") {
    header = (
      <View style={{ backgroundColor: accent, color: "#ffffff", paddingHorizontal: padX, paddingVertical: 22, flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          {name}
          {headline}
          {contactLine}
        </View>
        {photo ? <View style={{ marginLeft: 16 }}>{photo}</View> : null}
      </View>
    );
  } else if (template.header === "split") {
    header = (
      <View style={{ paddingHorizontal: padX, paddingTop: 26 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", borderBottomWidth: 1.6, borderBottomColor: accent, paddingBottom: 8 }}>
          <View style={{ flex: 1 }}>
            {name}
            {headline}
          </View>
          {sidebar ? null : (
            <View style={{ alignItems: "flex-end", opacity: 0.85, marginLeft: 12 }}>
              {contactItems.map((item) => (
                <Text key={item}>{item}</Text>
              ))}
            </View>
          )}
          {photo ? <View style={{ marginLeft: 14 }}>{photo}</View> : null}
        </View>
      </View>
    );
  } else {
    header = (
      <View
        style={{
          paddingHorizontal: padX,
          paddingTop: template.header === "topbar" ? 22 : 28,
          borderTopWidth: template.header === "topbar" ? 8 : 0,
          borderTopColor: accent,
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <View style={{ flex: 1 }}>
          {name}
          {headline}
          {contactLine}
        </View>
        {photo ? <View style={{ marginLeft: 16 }}>{photo}</View> : null}
      </View>
    );
  }

  /* ---- sections -------------------------------------------------------- */
  const summary = draft.summary ? (
    <View key="summary" wrap={false}>
      {template.heading === "plain" ? null : <Heading k="summary" />}
      <Text style={{ marginTop: template.heading === "plain" ? 10 : 0 }}>{draft.summary.text}</Text>
    </View>
  ) : null;

  const experience = draft.experience.length ? (
    <View key="experience">
      <Heading k="experience" />
      {draft.experience.map((e, i) =>
        timeline ? (
          <View key={i} wrap={false} style={{ marginTop: gap, borderLeftWidth: 1.5, borderLeftColor: tint(accent, 0.35), paddingLeft: 10 }}>
            <View style={{ position: "absolute", left: -4.5, top: 3, width: 7, height: 7, borderRadius: 3.5, backgroundColor: accent }} />
            <Text style={{ color: accent, fontWeight: 700, fontSize: base * 0.86 }}>{range(e.start_date, e.end_date)}</Text>
            <Text style={{ fontWeight: 700 }}>{[e.title, e.company].filter(Boolean).join(" · ")}</Text>
            <Bullets items={e.bullets} />
          </View>
        ) : (
          <View key={i} wrap={false} style={{ marginTop: gap }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontWeight: 700, flex: 1 }}>{[e.title, e.company].filter(Boolean).join(" · ")}</Text>
              <Text style={{ opacity: 0.7, marginLeft: 8 }}>{range(e.start_date, e.end_date)}</Text>
            </View>
            <Bullets items={e.bullets} />
          </View>
        ),
      )}
    </View>
  ) : null;

  const projects = draft.projects.length ? (
    <View key="projects">
      <Heading k="projects" />
      {draft.projects.map((p, i) => (
        <View key={i} wrap={false} style={{ marginTop: gap }}>
          {p.name ? <Text style={{ fontWeight: 700 }}>{p.name}</Text> : null}
          <Bullets items={p.bullets} />
        </View>
      ))}
    </View>
  ) : null;

  const education = draft.education.length ? (
    <View key="education">
      <Heading k="education" />
      {draft.education.map((e, i) => (
        <View key={i} wrap={false} style={{ marginTop: gap, flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ flex: 1 }}>
            <Text style={{ fontWeight: 700 }}>{e.institution}</Text>
            {[e.degree, e.field_of_study].filter(Boolean).length ? ` — ${[e.degree, e.field_of_study].filter(Boolean).join(", ")}` : ""}
          </Text>
          <Text style={{ opacity: 0.7, marginLeft: 8 }}>{range(e.start_date, e.end_date)}</Text>
        </View>
      ))}
    </View>
  ) : null;

  const skills = (onSide = false) =>
    draft.skills.length ? (
      <View key="skills" wrap={false}>
        <Heading k="skills" onDark={onSide && filled} />
        {onSide ? (
          draft.skills.map((s) => (
            <View key={s.name} style={{ flexDirection: "row", alignItems: "center", marginTop: 2 }}>
              <View style={{ width: 4, height: 4, backgroundColor: filled ? "#ffffff" : accent, marginRight: 5 }} />
              <Text>{s.name}</Text>
            </View>
          ))
        ) : template.chips ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: center ? "center" : "flex-start" }}>
            {draft.skills.map((s) => (
              <Text key={s.name} style={{ borderWidth: 0.8, borderColor: accent, color: accent, paddingHorizontal: 4, paddingVertical: 1, marginRight: 4, marginTop: 4, fontSize: base * 0.92 }}>
                {s.name}
              </Text>
            ))}
          </View>
        ) : (
          <Text>{draft.skills.map((s) => s.name).join("  ·  ")}</Text>
        )}
      </View>
    ) : null;

  const certifications = (onSide = false) =>
    draft.certifications.length ? (
      <View key="certifications" wrap={false}>
        <Heading k="certifications" onDark={onSide && filled} />
        {onSide ? draft.certifications.map((c, i) => <Text key={i} style={{ marginTop: 2 }}>{c.text}</Text>) : <Bullets items={draft.certifications} />}
      </View>
    ) : null;

  const languages = (onSide = false) =>
    draft.languages.length ? (
      <View key="languages" wrap={false}>
        <Heading k="languages" onDark={onSide && filled} />
        {onSide ? (
          draft.languages.map((l, i) => <Text key={i} style={{ marginTop: 2 }}>{l.text}</Text>)
        ) : (
          <Text>{draft.languages.map((l) => l.text).join("  ·  ")}</Text>
        )}
      </View>
    ) : null;

  const contactBlock = contactItems.length ? (
    <View key="contact" wrap={false}>
      <Heading k="contact" onDark={filled} />
      {contactItems.map((item) => (
        <Text key={item} style={{ marginTop: 2 }}>
          {item}
        </Text>
      ))}
    </View>
  ) : null;

  const story = template.educationFirst ? [summary, education, experience, projects] : [summary, experience, projects, education];

  let body: ReactElement;
  if (sidebar) {
    body = (
      <View style={{ flexDirection: template.body === "sidebarLeft" ? "row-reverse" : "row", flexGrow: 1, marginTop: 14 }}>
        <View style={{ flex: 1, paddingHorizontal: template.dense ? 24 : 30, paddingBottom: 28 }}>{story}</View>
        <View
          style={{
            width: "34%",
            paddingHorizontal: 16,
            paddingTop: 4,
            paddingBottom: 28,
            backgroundColor: filled ? accent : tint(accent, 0.08),
            color: filled ? "#ffffff" : ink,
          }}
        >
          {contactBlock}
          {skills(true)}
          {languages(true)}
          {certifications(true)}
        </View>
      </View>
    );
  } else {
    body = (
      <View style={{ paddingHorizontal: padX, paddingTop: onBanner ? 10 : 2, paddingBottom: 28 }}>
        {story}
        {skills()}
        {certifications()}
        {languages()}
      </View>
    );
  }

  return (
    <Document title={contact.full_name ?? "CV"} language={lang.code} creator="HireBit" producer="HireBit">
      <Page size="A4" style={{ fontFamily: family, fontSize: base, lineHeight: template.dense ? 1.35 : 1.45, color: ink, backgroundColor: "#ffffff" }}>
        {header}
        {body}
      </Page>
    </Document>
  );
}
