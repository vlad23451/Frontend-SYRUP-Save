import { useEffect, useRef } from 'react';

const useMessageLoader = ({
  messages,
  loadMore,
  hasMore,
  loadMoreNext,
  hasMoreNext,
  loading,
  scrollContainerRef
}) => {
  const topObserver = useRef(null);
  const bottomObserver = useRef(null);
  const scrollState = useRef({ anchorIndex: null, countBeforeLoad: 0 });

  useEffect(() => {
    if (loading) return;

    const currentMessages = messages || [];
    if (currentMessages.length === 0) return;
    
    // Top observer for loading older messages
    if (hasMore) {
      const topAnchorIndex = Math.min(25, currentMessages.length - 1);
      const topAnchorMessage = currentMessages[topAnchorIndex];
      if (topAnchorMessage && topAnchorMessage.id) {
        const topAnchorElement = document.getElementById(topAnchorMessage.id);
        if (topAnchorElement) {
          if (topObserver.current) topObserver.current.disconnect();
          topObserver.current = new IntersectionObserver(
            (entries) => {
              if (entries[0].isIntersecting && !loading) {
                scrollState.current = {
                  anchorIndex: topAnchorIndex,
                  countBeforeLoad: currentMessages.length,
                };
                loadMore();
              }
            },
            { root: scrollContainerRef.current, threshold: 0.1 }
          );
          topObserver.current.observe(topAnchorElement);
        }
      }
    } else {
      if (topObserver.current) topObserver.current.disconnect();
    }
    
    // Bottom observer for loading newer messages
    if (hasMoreNext) {
      const bottomAnchorIndex = Math.max(0, currentMessages.length - 25);
      const bottomAnchorMessage = currentMessages[bottomAnchorIndex];
      if (bottomAnchorMessage && bottomAnchorMessage.id) {
        const bottomAnchorElement = document.getElementById(bottomAnchorMessage.id);
        if (bottomAnchorElement) {
          if (bottomObserver.current) bottomObserver.current.disconnect();
          bottomObserver.current = new IntersectionObserver(
            (entries) => {
              if (entries[0].isIntersecting && !loading) {
                loadMoreNext();
              }
            },
            { root: scrollContainerRef.current, threshold: 0.1 }
          );
          bottomObserver.current.observe(bottomAnchorElement);
        }
      }
    } else {
      if (bottomObserver.current) bottomObserver.current.disconnect();
    }

    return () => {
      if (topObserver.current) topObserver.current.disconnect();
      if (bottomObserver.current) bottomObserver.current.disconnect();
    };
  }, [messages,
      hasMore,
      hasMoreNext,
      loading,
      loadMore,
      loadMoreNext,
      scrollContainerRef
    ]);

  return { scrollState };
};

export default useMessageLoader;
