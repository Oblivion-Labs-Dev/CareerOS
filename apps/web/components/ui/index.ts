/**
 * CareerOS UI primitives.
 *
 * Build pages from these rather than hand-rolling markup against global CSS —
 * that drift is what made each page feel like a different product. Every
 * primitive reads from the canonical tokens in globals.css, so anything
 * assembled from them is consistent by construction and theme-correct in both
 * light and dark.
 */

export { Button } from "./button";
export type { ButtonProps, ButtonSize, ButtonVariant } from "./button";

export { Card, CardBody, CardFooter, CardHeader, MetricCard } from "./card";
export type { CardPadding, CardProps, CardStatus, CardVariant } from "./card";

export { Input, SearchInput, Select, Textarea } from "./input";
export type { InputProps, SearchInputProps, SelectProps, TextareaProps } from "./input";

export { Badge, EmptyState, Skeleton, SkeletonText, Tabs } from "./feedback";
export type { BadgeProps, EmptyStateProps, SkeletonProps, StatusTone, TabItem } from "./feedback";

export { CompanyAvatar } from "./company-avatar";
export type { CompanyAvatarProps } from "./company-avatar";

export { MultiSelect } from "./multi-select";
export type { MultiSelectProps } from "./multi-select";

export { Modal } from "./modal";
export type { ModalProps } from "./modal";

export { ToastProvider, useToast } from "./toast";
export type { ToastOptions, ToastVariant } from "./toast";
