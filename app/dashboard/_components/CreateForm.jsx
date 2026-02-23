"use client"
import React, { useEffect, useState } from 'react'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { AiChatSession } from '@/configs/AiModal'
import { useUser } from '@clerk/nextjs'
import { db } from '@/configs'
import { jsonForms } from '@/configs/schema'
import moment from 'moment/moment'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { desc, eq } from 'drizzle-orm'

const PROMPT=",On Basis of description create JSON form with formTitle, formHeading along with fieldName, FieldTitle,FieldType, Placeholder, label , required fields, and checkbox and select field type options will be in array only and in JSON format"

const createFallbackFormJson = (description) => {
    const cleanDescription = String(description || '').trim();
    const shortTitle = cleanDescription
        ? cleanDescription.split(/[.!?\n]/)[0].trim().slice(0, 60)
        : 'Generated Form';

    const fallback = {
        formTitle: shortTitle || 'Generated Form',
        formHeading: cleanDescription || 'Please fill in the form details below.',
        fields: [
            {
                fieldName: 'fullName',
                fieldTitle: 'Full Name',
                fieldType: 'text',
                type: 'text',
                placeholder: 'Enter your full name',
                label: 'Full Name',
                required: true
            },
            {
                fieldName: 'email',
                fieldTitle: 'Email',
                fieldType: 'email',
                type: 'email',
                placeholder: 'Enter your email address',
                label: 'Email',
                required: true
            },
            {
                fieldName: 'phone',
                fieldTitle: 'Phone Number',
                fieldType: 'text',
                type: 'text',
                placeholder: 'Enter your phone number',
                label: 'Phone Number',
                required: false
            },
            {
                fieldName: 'message',
                fieldTitle: 'Message',
                fieldType: 'text',
                type: 'text',
                placeholder: 'Write your message',
                label: 'Message',
                required: false
            }
        ]
    };

    return JSON.stringify(fallback);
}

function CreateForm() {
    const [openDialog, setOpenDialog] = useState(false)
    const [userInput, setUserInput] = useState();
    const [loading, setLoading] = useState();
    const { user } = useUser();
    const route = useRouter();
    const [formList, setFormList] = useState();

    useEffect(() => {
        if (user) {
            GetFormList();
        }
    }, [user]);

    const GetFormList = async () => {
        const result = await db.select().from(jsonForms)
            .where(eq(jsonForms.createdBy, user?.primaryEmailAddress?.emailAddress))
            .orderBy(desc(jsonForms.id));

        setFormList(result);
    }

    const saveGeneratedForm = async (generatedForm) => {
        const resp = await db.insert(jsonForms)
            .values({
                jsonform: generatedForm,
                createdBy: user?.primaryEmailAddress?.emailAddress,
                createdAt: moment().format('DD/MM/yyyy')
            }).returning({ id: jsonForms.id });

        if (resp?.[0]?.id) {
            route.push('/edit-form/' + resp[0].id);
        }
    }

    const onCreateForm = async () => {
        if (formList?.length === 3) {
            toast('Upgrade to create unlimited forms')
            return;
        }
        if (!userInput?.trim()) {
            toast('Please enter a form description')
            return;
        }

        setLoading(true);
        try {
            const result = await AiChatSession.sendMessage("Description:" + userInput + PROMPT);
            const generatedForm = result?.response?.text?.();

            if (generatedForm) {
                await saveGeneratedForm(generatedForm);
            } else {
                toast('AI did not return a valid form. Please try again.')
            }
        } catch (error) {
            const retryAfterSeconds = error?.retryAfterSeconds;
            if (error?.code === 'GEMINI_RATE_LIMIT') {
                const fallbackForm = createFallbackFormJson(userInput);
                await saveGeneratedForm(fallbackForm);
                toast(retryAfterSeconds
                    ? `Gemini quota reached. Created a starter form instead. Try AI again in ~${retryAfterSeconds}s.`
                    : 'Gemini quota reached. Created a starter form instead.')
            } else if (error?.code === 'GEMINI_MISSING_API_KEY') {
                const fallbackForm = createFallbackFormJson(userInput);
                await saveGeneratedForm(fallbackForm);
                toast('Gemini API key is missing in deployment. Created a starter form instead.')
            } else {
                toast('Failed to generate form. Please check Gemini model/API key and try again.')
            }
        } finally {
            setLoading(false);
        }
    }

    return (
        <div>
            <Button onClick={() => setOpenDialog(true)}>+ Create Form</Button>
            <Dialog open={openDialog} onOpenChange={(open) => setOpenDialog(open)}>

                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Create new form</DialogTitle>
                        <DialogDescription>
                            Write a short description and generate your form with AI.
                        </DialogDescription>
                        <Textarea className="my-2"
                            onChange={(event) => setUserInput(event.target.value)}
                            placeholder="Write description of your form" />
                        <div className='flex gap-2 my-3 justify-end'>
                            <Button
                                onClick={() => setOpenDialog(false)}
                                variant="destructive">Cancel</Button>
                            <Button
                                disabled={loading}
                                onClick={() => onCreateForm()}>
                                {loading ?
                                    <Loader2 className='animate-spin' /> : 'Create'
                                }
                            </Button>
                        </div>
                    </DialogHeader>
                </DialogContent>
            </Dialog>
        </div>
    )
}

export default CreateForm;
