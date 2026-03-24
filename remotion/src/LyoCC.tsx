import {
  AbsoluteFill,
  Easing,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont as loadPlayfair } from "@remotion/google-fonts/PlayfairDisplay";
import { loadFont as loadDMSans } from "@remotion/google-fonts/DMSans";

const { fontFamily: playfair } = loadPlayfair("normal", {
  weights: ["400", "700"],
  subsets: ["latin"],
});

const { fontFamily: dmSans } = loadDMSans("normal", {
  weights: ["300", "400", "500"],
  subsets: ["latin"],
});

// Brand tokens
const CREAM = "#FAF8F5";
const CHARCOAL = "#111111";

// ─── Scene 1: Wordmark fade-in + slide to header (0–150 frames) ───────────────
const Scene1: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Fade in over 1s
  const fadeIn = interpolate(frame, [0, 1 * fps], [0, 1], {
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.quad),
  });

  // Hold until 3.5s, then slide up to header position by 5s
  const slideStart = 3.5 * fps;
  const slideEnd = 5 * fps;

  const slideProgress = spring({
    frame: frame - slideStart,
    fps,
    config: { damping: 200 },
    durationInFrames: slideEnd - slideStart,
  });

  // Center Y = 50%, header Y = 4%
  const centerY = 50;
  const headerY = 4;
  const translateY = interpolate(slideProgress, [0, 1], [centerY, headerY]);

  // Scale: large when centered, small when in header
  const scale = interpolate(slideProgress, [0, 1], [1, 0.38]);

  // X: centered → left
  const translateX = interpolate(slideProgress, [0, 1], [50, 4]);

  const isSliding = frame > slideStart;

  return (
    <AbsoluteFill style={{ background: CREAM }}>
      <div
        style={{
          position: "absolute",
          opacity: fadeIn,
          left: `${translateX}%`,
          top: `${translateY}%`,
          transform: isSliding
            ? `translate(-${isSliding ? translateProgress(slideProgress) : 50}%, -50%) scale(${scale})`
            : `translate(-50%, -50%) scale(${scale})`,
          transformOrigin: isSliding ? "left center" : "center center",
          whiteSpace: "nowrap",
        }}
      >
        <WordMark size={96} />
      </div>
    </AbsoluteFill>
  );
};

// Helper: avoid recalculating translate %
function translateProgress(p: number) {
  // Goes from 50% → 0% as slide progresses
  return interpolate(p, [0, 1], [50, 0]);
}

// ─── Reusable wordmark ────────────────────────────────────────────────────────
const WordMark: React.FC<{ size?: number }> = ({ size = 64 }) => (
  <span
    style={{
      fontFamily: playfair,
      fontSize: size,
      fontWeight: 700,
      color: CHARCOAL,
      letterSpacing: "-0.02em",
    }}
  >
    Ly
    <span style={{ fontStyle: "italic" }}>ō</span>
    {" "}
    <span style={{ fontWeight: 400 }}>CC</span>
  </span>
);

// ─── Persistent header (visible from Scene 2 onwards) ───────────────────────
const Header: React.FC = () => (
  <div
    style={{
      position: "absolute",
      top: 40,
      left: 64,
      zIndex: 100,
    }}
  >
    <WordMark size={36} />
  </div>
);

// ─── Scene 2: Headline types in word-by-word (150–360 frames) ────────────────
const HEADLINE_WORDS = ["Your", "clients", "get", "answers", "at", "10pm."];
const SUBHEADLINE = "You get your time back.";

const Scene2: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Each word appears every 18 frames
  const WORD_INTERVAL = 18;
  const visibleWords = Math.floor(frame / WORD_INTERVAL) + 1;

  // Subheadline fades in after all words
  const subDelay = HEADLINE_WORDS.length * WORD_INTERVAL + 20;
  const subOpacity = interpolate(frame, [subDelay, subDelay + fps], [0, 1], {
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ background: CREAM }}>
      <Header />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          gap: 32,
          paddingBottom: 40,
        }}
      >
        <div
          style={{
            fontFamily: playfair,
            fontSize: 96,
            fontWeight: 700,
            color: CHARCOAL,
            letterSpacing: "-0.03em",
            lineHeight: 1.1,
            textAlign: "center",
            maxWidth: 1400,
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "0 20px",
          }}
        >
          {HEADLINE_WORDS.map((word, i) => {
            const wordOpacity = interpolate(
              frame,
              [i * WORD_INTERVAL, i * WORD_INTERVAL + 10],
              [0, 1],
              { extrapolateRight: "clamp", extrapolateLeft: "clamp" }
            );
            const wordY = interpolate(
              frame,
              [i * WORD_INTERVAL, i * WORD_INTERVAL + 14],
              [20, 0],
              {
                extrapolateRight: "clamp",
                extrapolateLeft: "clamp",
                easing: Easing.out(Easing.quad),
              }
            );
            return (
              <span
                key={i}
                style={{
                  opacity: wordOpacity,
                  transform: `translateY(${wordY}px)`,
                  display: "inline-block",
                }}
              >
                {word}
              </span>
            );
          })}
        </div>
        <div
          style={{
            fontFamily: dmSans,
            fontSize: 44,
            fontWeight: 300,
            color: CHARCOAL,
            opacity: subOpacity * 0.65,
            letterSpacing: "0.01em",
          }}
        >
          {SUBHEADLINE}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ─── Scene 3: Split screen — chat + dashboard (360–600 frames) ───────────────
const ChatBubble: React.FC<{
  text: string;
  from: "client" | "lyo";
  delay: number;
}> = ({ text, from, delay }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const isLyo = from === "lyo";

  // Typewriter for Lyo's response
  const visibleChars = isLyo
    ? Math.max(0, Math.floor(((frame - delay) / (2 * fps)) * text.length))
    : text.length;

  const opacity = interpolate(frame, [delay, delay + 12], [0, 1], {
    extrapolateRight: "clamp",
    extrapolateLeft: "clamp",
  });

  const slideY = interpolate(frame, [delay, delay + 16], [16, 0], {
    extrapolateRight: "clamp",
    extrapolateLeft: "clamp",
    easing: Easing.out(Easing.quad),
  });

  return (
    <div
      style={{
        opacity,
        transform: `translateY(${slideY}px)`,
        display: "flex",
        justifyContent: isLyo ? "flex-start" : "flex-end",
        marginBottom: 16,
      }}
    >
      <div
        style={{
          background: isLyo ? CHARCOAL : "#E8E4DE",
          color: isLyo ? CREAM : CHARCOAL,
          borderRadius: isLyo ? "4px 18px 18px 18px" : "18px 4px 18px 18px",
          padding: "14px 20px",
          maxWidth: "85%",
          fontFamily: dmSans,
          fontSize: 22,
          fontWeight: 400,
          lineHeight: 1.5,
        }}
      >
        {text.slice(0, visibleChars)}
        {isLyo && visibleChars < text.length && (
          <span style={{ opacity: Math.sin(frame * 0.4) > 0 ? 1 : 0 }}>|</span>
        )}
      </div>
    </div>
  );
};

const PhoneChat: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const phoneSlide = spring({
    frame,
    fps,
    config: { damping: 200 },
    durationInFrames: 30,
  });
  const translateX = interpolate(phoneSlide, [0, 1], [-60, 0]);
  const opacity = interpolate(phoneSlide, [0, 1], [0, 1]);

  return (
    <div
      style={{
        opacity,
        transform: `translateX(${translateX}px)`,
        width: 420,
        background: "#fff",
        borderRadius: 32,
        boxShadow: "0 24px 80px rgba(0,0,0,0.12)",
        overflow: "hidden",
        border: "1px solid rgba(0,0,0,0.06)",
      }}
    >
      {/* Phone header */}
      <div
        style={{
          background: CHARCOAL,
          padding: "20px 24px 16px",
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: "50%",
            background: "#25D366",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 18,
          }}
        >
          💬
        </div>
        <div>
          <div
            style={{
              fontFamily: dmSans,
              fontSize: 16,
              fontWeight: 500,
              color: "#fff",
            }}
          >
            Lyō CC
          </div>
          <div
            style={{
              fontFamily: dmSans,
              fontSize: 12,
              color: "rgba(255,255,255,0.6)",
            }}
          >
            Your tax advisor
          </div>
        </div>
      </div>

      {/* Chat messages */}
      <div
        style={{
          padding: "20px 16px",
          background: "#F0EBE3",
          minHeight: 340,
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
        }}
      >
        <ChatBubble
          text="How much do I owe this year?"
          from="client"
          delay={10}
        />
        <ChatBubble
          text={`Based on your 2024 summary, your balance due is $1,448. Source: 2024 Tax Summary.`}
          from="lyo"
          delay={40}
        />
      </div>
    </div>
  );
};

const DashboardPanel: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const slideIn = spring({
    frame: frame - 15,
    fps,
    config: { damping: 200 },
    durationInFrames: 30,
  });
  const translateX = interpolate(slideIn, [0, 1], [60, 0]);
  const opacity = interpolate(slideIn, [0, 1], [0, 1]);

  // Badge appears at frame 80
  const badgeOpacity = interpolate(frame, [80, 95], [0, 1], {
    extrapolateRight: "clamp",
    extrapolateLeft: "clamp",
  });
  const badgeScale = spring({
    frame: frame - 80,
    fps,
    config: { damping: 15, stiffness: 200 },
    durationInFrames: 20,
  });

  return (
    <div
      style={{
        opacity,
        transform: `translateX(${translateX}px)`,
        width: 480,
        background: "#fff",
        borderRadius: 24,
        padding: 32,
        boxShadow: "0 24px 80px rgba(0,0,0,0.10)",
        border: "1px solid rgba(0,0,0,0.06)",
      }}
    >
      <div
        style={{
          fontFamily: dmSans,
          fontSize: 13,
          fontWeight: 500,
          color: "rgba(17,17,17,0.4)",
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          marginBottom: 20,
        }}
      >
        Firm Dashboard
      </div>

      {/* Stats row */}
      <div style={{ display: "flex", gap: 16, marginBottom: 28 }}>
        {[
          { label: "Active Clients", value: "142" },
          { label: "Queries Today", value: "37" },
        ].map((stat) => (
          <div
            key={stat.label}
            style={{
              flex: 1,
              background: "#FAF8F5",
              borderRadius: 12,
              padding: "16px 20px",
            }}
          >
            <div
              style={{
                fontFamily: playfair,
                fontSize: 32,
                fontWeight: 700,
                color: CHARCOAL,
              }}
            >
              {stat.value}
            </div>
            <div
              style={{
                fontFamily: dmSans,
                fontSize: 13,
                color: "rgba(17,17,17,0.5)",
                marginTop: 4,
              }}
            >
              {stat.label}
            </div>
          </div>
        ))}
      </div>

      {/* Pending approval item */}
      <div
        style={{
          background: "#FAF8F5",
          borderRadius: 12,
          padding: "16px 20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div>
          <div
            style={{
              fontFamily: dmSans,
              fontSize: 15,
              fontWeight: 500,
              color: CHARCOAL,
            }}
          >
            Sarah M. — balance query
          </div>
          <div
            style={{
              fontFamily: dmSans,
              fontSize: 13,
              color: "rgba(17,17,17,0.5)",
              marginTop: 2,
            }}
          >
            2 min ago · 2024 Tax Summary
          </div>
        </div>
        <div
          style={{
            opacity: badgeOpacity,
            transform: `scale(${badgeScale})`,
            background: "#111",
            color: "#FAF8F5",
            fontFamily: dmSans,
            fontSize: 12,
            fontWeight: 500,
            padding: "6px 14px",
            borderRadius: 20,
            whiteSpace: "nowrap",
          }}
        >
          ✓ Sent
        </div>
      </div>

      {/* Divider */}
      <div
        style={{
          height: 1,
          background: "rgba(17,17,17,0.08)",
          margin: "20px 0",
        }}
      />

      <div
        style={{
          fontFamily: dmSans,
          fontSize: 13,
          color: "rgba(17,17,17,0.4)",
          textAlign: "center",
        }}
      >
        All responses reviewed by your firm
      </div>
    </div>
  );
};

const Scene3: React.FC = () => {
  return (
    <AbsoluteFill style={{ background: CREAM }}>
      <Header />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          gap: 64,
          paddingTop: 60,
        }}
      >
        <PhoneChat />
        <DashboardPanel />
      </div>
    </AbsoluteFill>
  );
};

// ─── Scene 4: Feature callouts (600–780 frames) ──────────────────────────────
const FEATURES = [
  { icon: "💬", title: "WhatsApp-native AI", desc: "Meet clients where they already message" },
  { icon: "📄", title: "Document-aware responses", desc: "Answers grounded in your firm's files" },
  { icon: "✅", title: "Firm approval flows", desc: "Every response reviewed before it sends" },
];

const Scene4: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill style={{ background: CREAM }}>
      <Header />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          gap: 48,
          paddingTop: 60,
        }}
      >
        {FEATURES.map((feature, i) => {
          const delay = i * 40;
          const opacity = interpolate(frame, [delay, delay + 30], [0, 1], {
            extrapolateRight: "clamp",
            extrapolateLeft: "clamp",
          });
          const translateX = interpolate(frame, [delay, delay + 30], [-32, 0], {
            extrapolateRight: "clamp",
            extrapolateLeft: "clamp",
            easing: Easing.out(Easing.quad),
          });

          return (
            <div
              key={i}
              style={{
                opacity,
                transform: `translateX(${translateX}px)`,
                width: 380,
                background: "#fff",
                borderRadius: 24,
                padding: "40px 36px",
                boxShadow: "0 8px 40px rgba(0,0,0,0.06)",
                border: "1px solid rgba(0,0,0,0.05)",
              }}
            >
              <div style={{ fontSize: 48, marginBottom: 20 }}>{feature.icon}</div>
              <div
                style={{
                  fontFamily: playfair,
                  fontSize: 28,
                  fontWeight: 700,
                  color: CHARCOAL,
                  lineHeight: 1.2,
                  marginBottom: 12,
                }}
              >
                {feature.title}
              </div>
              <div
                style={{
                  fontFamily: dmSans,
                  fontSize: 18,
                  fontWeight: 300,
                  color: "rgba(17,17,17,0.55)",
                  lineHeight: 1.5,
                }}
              >
                {feature.desc}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ─── Scene 5: Outro (780–900 frames) ─────────────────────────────────────────
const Scene5: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const fadeIn = interpolate(frame, [0, 1 * fps], [0, 1], {
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.quad),
  });

  // Fade out last 0.5s
  const fadeOut = interpolate(
    frame,
    [3.5 * fps, 4 * fps],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const opacity = fadeIn * fadeOut;

  const subOpacity = interpolate(frame, [1.2 * fps, 2 * fps], [0, 1], {
    extrapolateRight: "clamp",
    extrapolateLeft: "clamp",
  });

  return (
    <AbsoluteFill style={{ background: CREAM }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          gap: 28,
          opacity,
        }}
      >
        <WordMark size={88} />
        <div
          style={{
            fontFamily: dmSans,
            fontSize: 32,
            fontWeight: 300,
            color: "rgba(17,17,17,0.6)",
            letterSpacing: "0.02em",
            opacity: subOpacity,
          }}
        >
          Meet the clients where they already are.
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ─── Main composition ─────────────────────────────────────────────────────────
export const LyoCC: React.FC = () => {
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill style={{ background: CREAM }}>
      {/* Scene 1: 0–150 (0–5s) */}
      <Sequence from={0} durationInFrames={5 * fps} premountFor={fps}>
        <Scene1 />
      </Sequence>

      {/* Scene 2: 150–360 (5–12s) */}
      <Sequence from={5 * fps} durationInFrames={7 * fps} premountFor={fps}>
        <Scene2 />
      </Sequence>

      {/* Scene 3: 360–600 (12–20s) */}
      <Sequence from={12 * fps} durationInFrames={8 * fps} premountFor={fps}>
        <Scene3 />
      </Sequence>

      {/* Scene 4: 600–780 (20–26s) */}
      <Sequence from={20 * fps} durationInFrames={6 * fps} premountFor={fps}>
        <Scene4 />
      </Sequence>

      {/* Scene 5: 780–900 (26–30s) */}
      <Sequence from={26 * fps} durationInFrames={4 * fps} premountFor={fps}>
        <Scene5 />
      </Sequence>
    </AbsoluteFill>
  );
};
