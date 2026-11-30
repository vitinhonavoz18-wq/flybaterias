"use client";
import { useParams } from "next/navigation";
import { StoresList } from "@/components/admin/stores-list";
export default function Page() { const { filtro } = useParams<{ filtro: string }>(); return <StoresList filter={filtro} />; }
