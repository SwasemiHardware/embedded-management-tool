import { useMutation } from "@tanstack/react-query"
import { accessTokenAtom, userAtom } from "../../state/atoms"
import { useSetRecoilState } from "recoil"
import { useNavigate } from "react-router-dom";
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';


export function useLogin(){
    const setAccessToken = useSetRecoilState(accessTokenAtom);
    const setUser = useSetRecoilState(userAtom);
    const navigate = useNavigate();

    return useMutation({
        mutationFn: async ({username, password}) => {
            const response = await fetch("http://localhost:8000/api/auth/login", {
                method: 'POST',
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({username, password}),
                credentials: "include",
            })

            if (!response.ok){
                throw new Error("Invalid Username or Password")
            }

            return response.json()
        },
        onSuccess: (data) => {
            setAccessToken(data.access_token);
            setUser(data.user);
            navigate("/dashboard", {replace: true});
        }
    })
}