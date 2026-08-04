'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { z } from 'zod';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@repo/design-system/components/ui/form';
import { Input } from '@repo/design-system/components/ui/input';
import { Textarea } from '@repo/design-system/components/ui/textarea';
import { Button } from '@repo/design-system/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@repo/design-system/components/ui/select';
import { channelInputSchema, type ChannelInput } from '@/lib/validations/channel';
import { createChannel, updateChannel } from '@/app/actions/channels';

type ChannelFormProps = {
  channelId?: string;
  defaultValues?: Partial<ChannelInput>;
};

// `channelInputSchema` applies `.default('MEDIUM')` to `defaultVideoLength`, so the
// schema's *input* type (what the form fields hold before submission) makes that field
// optional, while `ChannelInput` (the *output*/`z.infer` type) makes it required. Typing
// useForm's field values against the input type — and its transformed-submit-values
// against `ChannelInput` — keeps this aligned with what `zodResolver` actually returns.
type ChannelFormValues = z.input<typeof channelInputSchema>;

export function ChannelForm({ channelId, defaultValues }: ChannelFormProps) {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<ChannelFormValues, unknown, ChannelInput>({
    resolver: zodResolver(channelInputSchema),
    defaultValues: {
      name: defaultValues?.name ?? '',
      niche: defaultValues?.niche ?? '',
      targetAudience: defaultValues?.targetAudience ?? '',
      contentStyle: defaultValues?.contentStyle ?? '',
      defaultVideoLength: defaultValues?.defaultVideoLength ?? 'MEDIUM',
      customInstructions: defaultValues?.customInstructions ?? '',
    },
  });

  const onSubmit = async (values: ChannelInput) => {
    setSubmitError(null);
    try {
      if (channelId) {
        await updateChannel(channelId, values);
      } else {
        await createChannel(values);
      }
      router.push('/channels');
      router.refresh();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Something went wrong');
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input placeholder="Luxury Finance" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="niche"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Niche</FormLabel>
              <FormControl>
                <Input placeholder="Personal finance for high earners" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="targetAudience"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Target audience</FormLabel>
              <FormControl>
                <Input placeholder="25-40, urban professionals" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="contentStyle"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Content style</FormLabel>
              <FormControl>
                <Input placeholder="High-end documentary" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="defaultVideoLength"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Default video length</FormLabel>
              <Select onValueChange={field.onChange} defaultValue={field.value}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a length" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="SHORT">Short (~30-60s)</SelectItem>
                  <SelectItem value="MEDIUM">Medium (~5 min)</SelectItem>
                  <SelectItem value="LONG">Long (~10-15 min)</SelectItem>
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="customInstructions"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Custom instructions (optional)</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Anything else the AI should always know about this channel"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {submitError && <p className="text-sm text-destructive">{submitError}</p>}
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {channelId ? 'Save changes' : 'Create channel'}
        </Button>
      </form>
    </Form>
  );
}
