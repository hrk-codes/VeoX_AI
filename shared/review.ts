import type {Scene} from './creative.ts';

export type SceneAction = 'edit' | 'regenerate' | 'approve' | 'reject' | 'unlock' | 'feedback';
export type Review = {
  version: number;
  variant: number;
  status: 'pending' | 'approved' | 'rejected';
  action: SceneAction | 'created';
  revision: number;
  at: string;
  feedback?: string;
  pictureKey?: string;
  approval?: {key: string; digest: string};
};
export type SceneChange = {
  revision: number;
  action: SceneAction;
  feedback?: string;
  scene?: Scene;
  digest?: string;
};
export type Preview = {id: string; key: string; digest: string; image: string; generated: boolean};
export type HistoryEntry = {review: Review; scene: Scene; key: string; imageId?: string};
export function initialReview(createdAt: string): Review {
  return {version: 1, variant: 0, status: 'pending', action: 'created', revision: 1, at: createdAt};
}
