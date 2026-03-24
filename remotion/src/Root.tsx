import { Composition } from "remotion";
import { LyoCC } from "./LyoCC";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="LyoCC"
      component={LyoCC}
      durationInFrames={900}
      fps={30}
      width={1920}
      height={1080}
    />
  );
};
