import { IPageResponse } from './common';
export interface HistoryItem {
    id: number;
    path: string;
    createTime: string;
}
export type IHistroyResponse = IPageResponse<HistoryItem>;
