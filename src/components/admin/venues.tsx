"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo, useRef, useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { EntityArtwork } from "@/components/ui/entity-artwork";
import { EmptyState } from "@/components/ui/states";
import { tabCount } from "@/lib/admin/counts-sync";
import { venueFormSchema } from "@/lib/admin/schemas";
import { formatNumber } from "@/lib/format";
import { courtTypeLabels } from "@/lib/labels";
import { COURT_TYPES, type CourtType, type Venue } from "@/types";
import { savedWhere, useAdmin } from "./admin-provider";
import { deriveSlug, matchesSearch, newAdminId, textOrNull } from "./helpers";
import { ImageUploadField } from "./image-upload";
import {
    DeleteAction,
    Field,
    ListCard,
    Modal,
    PageHeader,
    Pagination,
    RowActions,
    SearchInput,
    SelectField,
    inputClasses,
    paginate,
} from "./ui";
import { useAdminList } from "./use-admin-list";

// Venues screen: courts/halls with their governorate and optional
// details (address, coordinates, capacity, ...). Same pattern as the
// clubs screen: server search/pagination in database mode, client
// filtering over the overlay in local mode. A venue linked to matches
// cannot be deleted (guarded client- and server-side).

const PER_PAGE = 20;

export function VenuesScreen() {
    const { dataset, mode, counts } = useAdmin();
    const serverList = mode === "database";
    const [form, setForm] = useState<Venue | "new" | null>(null);
    const [query, setQuery] = useState("");
    const [governorateFilter, setGovernorateFilter] = useState("");
    const [page, setPage] = useState(1);

    const filtered = useMemo(() => {
        if (!dataset) return [];
        const governorateName = new Map(dataset.governorates.map((item) => [item.id, item.name]));
        return dataset.venues.filter((venue) => {
            if (governorateFilter && venue.governorateId !== governorateFilter) return false;
            return matchesSearch(
                `${venue.name} ${venue.area ?? ""} ${venue.address} ${venue.slug} ${
                    governorateName.get(venue.governorateId) ?? ""
                }`,
                query,
            );
        });
    }, [dataset, query, governorateFilter]);

    const remote = useAdminList<Venue>(
        "venues",
        {
            q: query,
            page,
            pageSize: PER_PAGE,
            sort: "name",
            dir: "asc",
            filters: governorateFilter ? { governorateId: governorateFilter } : {},
        },
        serverList,
    );

    if (!dataset) return null;

    const venuesPage = serverList
        ? { items: remote.items, page, pageCount: remote.pageCount, total: remote.total }
        : paginate(filtered, page, PER_PAGE);
    const governorateName = (id: string) =>
        dataset.governorates.find((item) => item.id === id)?.name ?? null;
    const total = tabCount(counts?.venues, dataset.venues.length);

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="الملاعب"
                description={`إدارة الملاعب والصالات (${formatNumber(total)} ملعب). كل ملعب مربوط بمحافظة، وباقي التفاصيل اختيارية وبتظهر في صفحة الملعب العامة لو موجودة.`}
            />
            <div className="flex flex-col gap-4">
                <div className="grid gap-3 lg:grid-cols-[1fr_20rem_auto] lg:items-end">
                    <SearchInput
                        busy={serverList && remote.loading}
                        label="بحث في الملاعب"
                        placeholder="ابحث باسم الملعب أو المنطقة أو العنوان..."
                        value={query}
                        onChange={(value) => {
                            setQuery(value);
                            setPage(1);
                        }}
                    />
                    <SelectField
                        label="فلترة بالمحافظة"
                        value={governorateFilter}
                        placeholder="كل المحافظات"
                        options={dataset.governorates.map((governorate) => ({
                            value: governorate.id,
                            label: governorate.name,
                        }))}
                        onChange={(value) => {
                            setGovernorateFilter(value);
                            setPage(1);
                        }}
                    />
                    <Button onClick={() => setForm("new")}>إضافة ملعب</Button>
                </div>
                {serverList && remote.error ? (
                    <EmptyState title="تعذّر جلب الملاعب" description={remote.error} />
                ) : serverList && remote.loading && venuesPage.items.length === 0 ? (
                    <p className="py-10 text-center text-ink-soft" role="status">
                        جارٍ تحميل الملاعب...
                    </p>
                ) : venuesPage.items.length === 0 ? (
                    <EmptyState
                        title="مفيش ملاعب مطابقة"
                        description="جرّب كلمة بحث تانية أو غيّر فلتر المحافظة، أو أضف ملعبًا جديدًا."
                        action={<Button onClick={() => setForm("new")}>إضافة ملعب</Button>}
                    />
                ) : (
                    <>
                        <ListCard>
                            <ul className="divide-y divide-white/5">
                                {venuesPage.items.map((venue) => (
                                    <li
                                        key={venue.id}
                                        className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                                    >
                                        <EntityArtwork
                                            seed={venue.name}
                                            src={venue.imageUrl}
                                            className="h-11 w-16 shrink-0"
                                            sizes="64px"
                                            imageClassName="object-cover object-right"
                                        />
                                        <div className="min-w-0 flex-1 basis-64">
                                            <p className="break-words font-bold">{venue.name}</p>
                                            <p className="mt-0.5 break-words text-sm text-ink-soft">
                                                {[
                                                    governorateName(venue.governorateId),
                                                    venue.area,
                                                    venue.address || null,
                                                    venue.courtType
                                                        ? courtTypeLabels[venue.courtType]
                                                        : null,
                                                    venue.capacity
                                                        ? `${formatNumber(venue.capacity)} متفرج`
                                                        : null,
                                                    `/${venue.slug}`,
                                                ]
                                                    .filter(Boolean)
                                                    .join(" — ")}
                                            </p>
                                        </div>
                                        <RowActions onEdit={() => setForm(venue)}>
                                            <DeleteAction
                                                collection="venues"
                                                id={venue.id}
                                                label={venue.name}
                                                effect="الملعب هيتشال من قسم الملاعب العام. لو مرتبط بمباريات، الحذف هيتمنع لحد ما تنقل المباريات لملعب آخر أو تحذفها الأول."
                                            />
                                        </RowActions>
                                    </li>
                                ))}
                            </ul>
                        </ListCard>
                        <Pagination
                            page={venuesPage.page}
                            pageCount={venuesPage.pageCount}
                            total={venuesPage.total}
                            onPage={setPage}
                        />
                    </>
                )}
            </div>
            {form !== null ? (
                <VenueForm venue={form === "new" ? null : form} onClose={() => setForm(null)} />
            ) : null}
        </div>
    );
}

// ---------------------------------------------------------------------------
// Venue form
// ---------------------------------------------------------------------------

type VenueFormValues = {
    name: string;
    slug: string;
    governorateId: string;
    address: string;
    area: string;
    latitude: number | null;
    longitude: number | null;
    mapUrl: string;
    imageUrl: string;
    description: string;
    capacity: number | null;
    courtType: CourtType | null;
    surface: string;
    facilitiesText: string;
    openingHours: string;
};

function VenueForm({ venue, onClose }: { venue: Venue | null; onClose: () => void }) {
    const { dataset, mode, upsert, toast } = useAdmin();
    const slugTouched = useRef(Boolean(venue));

    const form = useForm<VenueFormValues>({
        resolver: zodResolver(venueFormSchema) as Resolver<VenueFormValues>,
        defaultValues: {
            name: venue?.name ?? "",
            slug: venue?.slug ?? "",
            governorateId: venue?.governorateId ?? "",
            address: venue?.address ?? "",
            area: venue?.area ?? "",
            latitude: venue?.latitude ?? null,
            longitude: venue?.longitude ?? null,
            mapUrl: venue?.mapUrl ?? "",
            imageUrl: venue?.imageUrl ?? "",
            description: venue?.description ?? "",
            capacity: venue?.capacity ?? null,
            courtType: venue?.courtType ?? null,
            surface: venue?.surface ?? "",
            facilitiesText: (venue?.facilities ?? []).join("، "),
            openingHours: venue?.openingHours ?? "",
        },
    });
    const { control, handleSubmit, setValue, setError, formState } = form;
    const errors = formState.errors;

    if (!dataset) return null;

    async function onSubmit(values: VenueFormValues) {
        const entity: Venue = {
            id: venue?.id ?? newAdminId("venue"),
            slug: values.slug.trim(),
            name: values.name.trim(),
            address: values.address.trim(),
            area: textOrNull(values.area),
            governorateId: values.governorateId,
            latitude: values.latitude,
            longitude: values.longitude,
            mapUrl: textOrNull(values.mapUrl),
            imageUrl: textOrNull(values.imageUrl),
            description: textOrNull(values.description),
            capacity: values.capacity,
            courtType: values.courtType,
            surface: textOrNull(values.surface),
            facilities: values.facilitiesText
                .split(/[،,\n]/)
                .map((item) => item.trim())
                .filter(Boolean),
            openingHours: textOrNull(values.openingHours),
        };
        if (
            !(await upsert("venues", entity, entity.name, (info) => {
                if (info.field === "slug") setError("slug", { message: info.message });
            }))
        )
            return;
        toast(
            venue
                ? `اتحفظ تعديل ملعب «${entity.name}» ${savedWhere(mode)}.`
                : `اتضاف ملعب «${entity.name}» ${savedWhere(mode)}.`,
        );
        onClose();
    }

    const textField = (
        name:
            | "name"
            | "slug"
            | "address"
            | "area"
            | "mapUrl"
            | "surface"
            | "facilitiesText"
            | "openingHours",
        label: string,
        options?: { dir?: "ltr"; hint?: string },
    ) => (
        <Controller
            control={control}
            name={name}
            render={({ field }) => (
                <Field label={label} error={errors[name]?.message} hint={options?.hint}>
                    <input
                        type="text"
                        dir={options?.dir}
                        value={field.value}
                        onChange={(event) => {
                            field.onChange(event.target.value);
                            if (name === "slug") slugTouched.current = true;
                            if (!slugTouched.current && name === "name") {
                                setValue("slug", deriveSlug(event.target.value));
                            }
                        }}
                        className={`${inputClasses} ${options?.dir === "ltr" ? "text-start" : ""}`}
                    />
                </Field>
            )}
        />
    );

    const numberField = (
        name: "latitude" | "longitude" | "capacity",
        label: string,
        options?: { step?: string; min?: number; max?: number; hint?: string },
    ) => (
        <Controller
            control={control}
            name={name}
            render={({ field }) => (
                <Field label={label} error={errors[name]?.message} hint={options?.hint}>
                    <input
                        type="number"
                        inputMode="decimal"
                        dir="ltr"
                        step={options?.step ?? "1"}
                        min={options?.min}
                        max={options?.max}
                        value={field.value ?? ""}
                        onChange={(event) =>
                            field.onChange(
                                event.target.value.trim() === ""
                                    ? null
                                    : Number(event.target.value),
                            )
                        }
                        className={`${inputClasses} font-score tabular-nums`}
                    />
                </Field>
            )}
        />
    );

    return (
        <Modal title={venue ? "تعديل ملعب" : "إضافة ملعب"} onClose={onClose} wide>
            <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                    {textField("name", "اسم الملعب")}
                    {textField("slug", "الرابط المختصر (slug)", {
                        dir: "ltr",
                        hint: "حروف إنجليزية صغيرة وأرقام وشرطات فقط. لو الاسم عربي بس، اكتبه هنا بالإنجليزية.",
                    })}
                    <Controller
                        control={control}
                        name="governorateId"
                        render={({ field }) => (
                            <SelectField
                                label="المحافظة"
                                value={field.value}
                                placeholder="اختر المحافظة"
                                error={errors.governorateId?.message}
                                options={dataset.governorates.map((governorate) => ({
                                    value: governorate.id,
                                    label: governorate.name,
                                }))}
                                onChange={field.onChange}
                            />
                        )}
                    />
                    {textField("area", "المنطقة / الحي (اختياري)")}
                    {textField("address", "العنوان (اختياري)")}
                    {textField("mapUrl", "رابط الموقع على الخريطة (اختياري)", {
                        dir: "ltr",
                        hint: "رابط Google Maps المباشر لو موجود.",
                    })}
                    {numberField("latitude", "خط العرض (اختياري)", {
                        step: "any",
                        min: -90,
                        max: 90,
                        hint: "الإحداثيات تُدخل كاملة معًا أو تُترك فارغة.",
                    })}
                    {numberField("longitude", "خط الطول (اختياري)", {
                        step: "any",
                        min: -180,
                        max: 180,
                    })}
                    <Controller
                        control={control}
                        name="courtType"
                        render={({ field }) => (
                            <SelectField
                                label="نوع الملعب (اختياري)"
                                value={field.value ?? ""}
                                placeholder="غير محدد"
                                error={errors.courtType?.message}
                                options={COURT_TYPES.map((type) => ({
                                    value: type,
                                    label: courtTypeLabels[type],
                                }))}
                                onChange={(value) =>
                                    field.onChange(value ? (value as CourtType) : null)
                                }
                            />
                        )}
                    />
                    {numberField("capacity", "السعة بالمتفرجين (اختياري)", { min: 0 })}
                    {textField("surface", "الأرضية (اختياري)", {
                        hint: "مثل: باركيه خشبي.",
                    })}
                    {textField("openingHours", "مواعيد العمل (اختياري)")}
                    {textField("facilitiesText", "المرافق (اختياري)", {
                        hint: "افصل بينها بفاصلة، مثل: موقف سيارات، غرف ملابس.",
                    })}
                    <Controller
                        control={control}
                        name="imageUrl"
                        render={({ field }) => (
                            <ImageUploadField
                                label="صورة الملعب — ارفع من جهازك أو رابط"
                                value={field.value}
                                onChange={field.onChange}
                                error={errors.imageUrl?.message}
                            />
                        )}
                    />
                </div>
                <Controller
                    control={control}
                    name="description"
                    render={({ field }) => (
                        <Field label="نبذة عن الملعب (اختياري)" error={errors.description?.message}>
                            <textarea
                                rows={3}
                                value={field.value}
                                onChange={field.onChange}
                                className={inputClasses}
                            />
                        </Field>
                    )}
                />
                <div className="flex flex-wrap gap-3 border-t border-white/10 pt-5">
                    <Button type="submit">{venue ? "حفظ التعديل" : "إضافة الملعب"}</Button>
                    <Button variant="secondary" onClick={onClose}>
                        إلغاء
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
