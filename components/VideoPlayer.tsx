import React, { useEffect } from 'react';

interface VideoPlayerProps {
  videoUrl?: string | null;
  videoRef: React.RefObject<HTMLVideoElement>;
  stream?: MediaStream | null;
  isLive?: boolean;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({ videoUrl, videoRef, stream, isLive = false }) => {
  
  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    } else if (videoRef.current && videoUrl) {
      videoRef.current.srcObject = null; // Clear any existing stream
      videoRef.current.src = videoUrl;
    }
  }, [stream, videoUrl, videoRef]);
  
  return (
    <div className="w-full max-w-2xl mx-auto mt-8 rounded-lg overflow-hidden shadow-lg bg-black">
      <video
        ref={videoRef}
        controls={!isLive}
        autoPlay={isLive}
        muted={isLive}
        playsInline={isLive}
        className="w-full h-auto"
        onLoadedMetadata={() => {
            if(videoRef.current && !isLive && videoUrl) videoRef.current.currentTime = 0.01;
        }}
      />
    </div>
  );
};