import RatingsDisplay from '@app/components/RatingsDisplay';
import SidePanel from '@app/components/SidePanel';
import type { TitleRating } from '@contract/ratings';

interface RatingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  year?: number;
  /** The selected title's ratings, read from its own record. */
  ratings: TitleRating[];
}

/** One title's ratings, in the side panel. */
export default function RatingsPanel({ isOpen, onClose, title, year, ratings }: RatingsPanelProps) {
  return (
    <SidePanel
      open={isOpen}
      onClose={onClose}
      title={title}
      subtitle={year}
      label={`Ratings for ${title}`}
    >
      <RatingsDisplay ratings={ratings} />
    </SidePanel>
  );
}
