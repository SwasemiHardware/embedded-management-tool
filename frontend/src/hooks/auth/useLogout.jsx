import { useMutation, useQueryClient } from "@tanstack/react-query";
import { accessTokenAtom, userAtom } from "../../state/atoms";
import { useRecoilState, useSetRecoilState } from "recoil";
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';



export function useLogout(){
    const [accessToken, setAccessToken] = useRecoilState(accessTokenAtom);
    const setUser = useSetRecoilState(userAtom);
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async () => {
            const response = await fetch("http://localhost:8000/api/auth/logout", {
                method: "POST",
                credentials: "include",
                headers: {
                    Authorization: `Bearer ${accessToken}`
                }
            });

            // Try to parse response payload (both success and error)
            let payload = null;
            try {
                payload = await response.json();
            } catch {
                payload = null;
            }

            // IMPORTANT: make non-2xx fail the mutation (so UI can stop loading)
            if (!response.ok) {
                const err = new Error(payload?.message || "Logout failed");
                err.status = response.status;
                err.payload = payload;
                throw err;
            }

            return payload;
        },
        // Only clear auth cache if logout succeeded.
        // Navigation is now handled by the caller so success loader can be shown.
        onSuccess: () => {
            setAccessToken(null);
            setUser(null);
            queryClient.clear();
        },
    })
}