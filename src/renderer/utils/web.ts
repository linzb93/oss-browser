import axios from 'axios';
/**
 * 判断是否为URL
 * @param text 输入文本
 * @returns 是否为URL
 */
export const isURL = (text: string): boolean => {
    return /^(http|https):\/\/[^ "]+$/.test(text);
};


export const isUrlAccessable = async (url: string) => {
    try {
        await axios.get(url);
        return true;
    } catch {
        return false;
    }
};
