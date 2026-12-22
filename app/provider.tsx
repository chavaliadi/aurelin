"use client";

import { api } from "@/convex/_generated/api";
import { useConvexAuth, useMutation } from "convex/react";
import React, { useEffect } from "react";

function Provider({ children,
}: Readonly<{
    children: React.ReactNode;
}>
) {
    const { isAuthenticated } = useConvexAuth();
    const createUser = useMutation(api.user.CreateNewUser);

    useEffect(() => {
        if (!isAuthenticated) return;
        let cancelled = false;
        (async () => {
            await createUser({});
            if (cancelled) return;
        })();
        return () => {
            cancelled = true;
        };
    }, [isAuthenticated, createUser]);

    return <div>{children}</div>;
}

export default Provider;