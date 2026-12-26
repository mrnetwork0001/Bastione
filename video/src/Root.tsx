import React from "react";
import { Composition, Still } from "remotion";
import { Film } from "./Film";
import { PosterArt } from "./scenes/End";
import { T } from "./timing";
import { YouTubeThumb } from "./Thumb";

export const Root: React.FC = () => (
  <>
    <Composition id="Bastione" component={Film} durationInFrames={T.totalFrames} fps={T.fps} width={1920} height={1080} />
    <Still id="YouTubeThumbnail" component={YouTubeThumb} width={1920} height={1080} />
    <Still id="Poster" component={PosterArt} width={1920} height={1080} />
  </>
);
