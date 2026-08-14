import { useQuery } from "@tanstack/react-query";
import { accessTokenAtom } from "../../state/atoms";
import { useRecoilValue } from "recoil";
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';



export function useUser(){
    const accessToken = useRecoilValue(accessTokenAtom);
   
    return useQuery({
        queryKey: ['user'],
        enabled: Boolean(accessToken), 
        queryFn: async () => {
            const response = await fetch("http://localhost:8000/api/auth/me",{
                method: "GET",
                credentials: "include",
                headers: {
                    Authorization: `Bearer ${accessToken}`
                }
            })
            if (!response.ok){
                throw new Error("Not authenticated")
            }
            const data = await response.json();
            return data.user ?? data;
        }
    })
}